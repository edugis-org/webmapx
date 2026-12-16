// src/config/validator.ts
// Runtime validator for WebMapX configuration files

import {
  isUiFont, isUiPalette, isUiStyle, isUiTheme,
  UI_FONT_VALUES, UI_PALETTE_VALUES, UI_STYLE_VALUES, UI_THEME_VALUES,
} from '../utils/appearance.js';
import { TOOL_PALETTE } from '../utils/tool-accent.js';
import { PORTOLAN_LOAD_MODES } from '../utils/portolan-catalog.js';
import { isReprojectUrl, parseReprojectUrl } from '../map/reproject/reproject-url.js';
import { CONFIG_SCHEMA_VERSION, configVersionStatus } from './schema-version.js';
import {
  STANDALONE_TAGS,
  SUBTOOL_CONTAINER_TYPES,
  TAGLESS_TOOL_IDS,
  TOOL_ELEMENT_TAGS,
  canonicalToolId,
} from '../tools/tool-registry.js';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationMessage {
  severity: ValidationSeverity;
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationMessage[];
  warnings: ValidationMessage[];
}

// Known keys for each config section
const KNOWN_SEARCH_PROVIDERS = new Set(['nominatim']);

const KNOWN_KEYS = {
  root: ['version', 'baseUrl', 'apiKeysFile', 'project', 'map', 'runtimeMap', 'layerData', 'catalog', 'library', 'state', 'ui', 'tools', 'stories', 'plugins', '_devTools'],
  map: ['label', 'center', 'zoom', 'minZoom', 'maxZoom', 'minPitch', 'maxPitch', 'type', 'style', 'styleUrl', 'bearing', 'pitch', 'projection', 'backgroundColor'],
  runtimeMap: ['minZoom', 'maxZoom', 'minPitch', 'maxPitch', 'maxBounds'],
  layerData: ['sources', 'layers', 'attributeMetadata'],
  catalog: ['label', 'tree', 'sources', 'layers'],
  treeNode: ['label', 'layerId', 'selectionMode', 'selectionGroup', 'allowNone', 'stackOrder', 'checked', 'expanded', 'children', 'separator',
    // A capabilities node: its layers come from a WMS GetCapabilities document.
    // A portolan node: from a Portolan catalog.
    'type', 'url', 'allowedLayers', 'deniedLayers', 'tilecacheUrl', 'load'],
  state: ['activeBackground', 'activeLayers', 'activeExclusiveLayers', 'terrainEnabled'],
  stateLayer: ['id', 'ref', 'layerId', 'visible', 'timeState', 'paint', 'layout', 'metadata', 'source', 'type'],
  sourceBase: ['id', 'type', 'attribution'],
  sourceRaster: ['service', 'url', 'tiles', 'tileSize', 'minzoom', 'maxzoom', 'bounds', 'scheme', 'volatile', 'attribution', 'layers', 'format', 'transparent', 'version', 'crs'],
  sourceGeojson: ['data', 'attribution', 'minzoom', 'maxzoom', 'bounds', 'buffer', 'tolerance', 'cluster', 'clusterRadius', 'clusterMaxZoom', 'lineMetrics', 'generateId'],
  sourceVector: ['url', 'tiles', 'bounds', 'scheme', 'minzoom', 'maxzoom', 'attribution', 'volatile'],
  sourceRasterDem: ['tiles', 'url', 'tileSize', 'encoding', 'maxzoom', 'attribution'],
  layer: ['id', 'type', 'source', 'source-layer', 'sources', 'layers', 'url', 'annotation', 'fallbackLayerId', 'singleGroup', 'title', 'metadata', 'minzoom', 'maxzoom', 'paint', 'layout', 'filter', 'featureInfoLimit'],
  styleLayer: ['id', 'type', 'source', 'sourceLayer', 'source-layer', 'metadata', 'minzoom', 'maxzoom', 'paint', 'layout', 'filter'],
  tool: ['enabled', 'label', 'icon'],
  toolInsetMap: ['enabled', 'type', 'position', 'label', 'icon', 'zoomOffset', 'baseScale', 'styleUrl', 'background'],
  toolInsetMapBackground: ['service', 'url', 'tiles', 'attribution', 'tileSize'],
  toolSearch: ['enabled', 'type', 'label', 'title', 'icon', 'endpoint', 'params', 'maxResults', 'defaultZoom', 'marker', 'persistOnSelect', 'provider', 'attribution'],
};

const VALID_MAP_TYPES = ['maplibre', 'openlayers', 'leaflet', 'cesium'];
const VALID_SOURCE_TYPES = ['raster', 'geojson', 'vector', 'raster-dem'];
const VALID_RASTER_SERVICES = ['xyz', 'wms', 'wmts'];
const VALID_LAYER_TYPES = ['background', 'fill', 'line', 'circle', 'symbol', 'raster', 'fill-extrusion', 'heatmap', 'hillshade'];
const VALID_TREE_SELECTION_MODES = ['multiple', 'single'];

/**
 * Validates a WebMapX configuration object.
 */
export function validateConfig(config: unknown): ValidationResult {
  const errors: ValidationMessage[] = [];
  const warnings: ValidationMessage[] = [];

  if (!isObject(config)) {
    errors.push({ severity: 'error', path: '', message: 'Configuration must be an object' });
    return { valid: false, errors, warnings };
  }

  const cfg = config as Record<string, unknown>;

  // Check for unknown root keys
  checkUnknownKeys(cfg, KNOWN_KEYS.root, '', warnings);

  validateSchemaVersion(cfg.version, warnings);

  // Validate map section
  validateMapSection(cfg.map, errors, warnings);

  // Validate optional runtime map section
  validateRuntimeMapSection(cfg.runtimeMap, errors, warnings);

  // Cross-check: initial center should lie within maxBounds (engines clamp, but warn the author)
  const maxBounds = isObject(cfg.runtimeMap) ? (cfg.runtimeMap as Record<string, unknown>).maxBounds : undefined;
  const mapCenter = isObject(cfg.map) ? (cfg.map as Record<string, unknown>).center : undefined;
  if (
    Array.isArray(maxBounds) && maxBounds.length === 4 && maxBounds.every((v) => typeof v === 'number') &&
    Array.isArray(mapCenter) && mapCenter.length === 2 && mapCenter.every((v) => typeof v === 'number')
  ) {
    const [west, south, east, north] = maxBounds as number[];
    const [lng, lat] = mapCenter as number[];
    if (lng < west || lng > east || lat < south || lat > north) {
      warnings.push({ severity: 'warning', path: 'map.center', message: '"center" lies outside "runtimeMap.maxBounds" — the map will clamp to the bounds on load' });
    }
  }

  let layerIds = new Set<string>();

  if (cfg.layerData !== undefined) {
    ({ layerIds } = validateLayerDataSection(cfg.layerData, errors, warnings, 'layerData'));
  }

  if (cfg.catalog !== undefined) {
    warnings.push({ severity: 'warning', path: 'catalog', message: '"catalog" is deprecated; use "layerData" and place tree under layerTree tool config' });
    const legacy = validateCatalogSection(cfg.catalog, errors, warnings);
    if (cfg.layerData === undefined) {
      layerIds = legacy.layerIds;
    }
  }

  if (cfg.layerData === undefined && cfg.catalog === undefined) {
    errors.push({ severity: 'error', path: 'layerData', message: 'Missing required "layerData" section' });
  }

  // Validate optional state section
  validateStateSection(cfg.state, layerIds, errors, warnings);

  // Validate tools section (optional)
  if (cfg.tools !== undefined) {
    validateToolsSection(cfg.tools, 'tools', layerIds, errors, warnings);
  }

  // Validate stories section (optional)
  if (cfg.stories !== undefined) {
    validateStoriesSection(cfg.stories, layerIds, errors, warnings);
  }

  validatePlugins(cfg.plugins, warnings);

  validateUiSection(cfg.ui, warnings);

  // Cross-reference validation is done within validateCatalogSection

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Accepts both shapes a config file may use for `sources` and `layers`.
 *
 * The loader takes an object keyed by id ("Old format: object keyed by id" in
 * `normalizeLayerMap`) and turns it into the array the rest of the code expects,
 * injecting each key as the entry's `id` — and it does that *before* calling
 * this validator, so the app has always accepted both. A validator run over the
 * raw file, which is what a CI gate does, sees the original shape and must too;
 * otherwise a config the app loads happily reports 37 errors.
 *
 * The keys are returned alongside so a message can say `layers.osm` rather than
 * `layers[3]`, which for an object-keyed file would mean counting.
 */
function asEntryList(value: unknown): { entries: unknown[]; keys?: string[] } | null {
  if (Array.isArray(value)) return { entries: value };
  if (!isObject(value)) return null;

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return {
    entries: keys.map((key) => {
      const entry = record[key];
      return isObject(entry) ? { id: key, ...(entry as Record<string, unknown>) } : entry;
    }),
    keys,
  };
}

/** Path of one entry, by key for the object form and by index for an array. */
function entryPath(basePath: string, index: number, keys?: string[]): string {
  return keys ? `${basePath}.${keys[index]}` : `${basePath}[${index}]`;
}

function validateLayerDataSection(
  layerData: unknown,
  errors: ValidationMessage[],
  warnings: ValidationMessage[],
  path: string,
): { sourceIds: Set<string>; layerIds: Set<string> } {
  const sourceIds = new Set<string>();
  const layerIds = new Set<string>();

  if (!isObject(layerData)) {
    errors.push({ severity: 'error', path, message: `"${path}" must be an object` });
    return { sourceIds, layerIds };
  }

  const c = layerData as Record<string, unknown>;
  checkUnknownKeys(c, KNOWN_KEYS.layerData, path, warnings);

  const sourceList = asEntryList(c.sources);
  if (c.sources === undefined) {
    errors.push({ severity: 'error', path: `${path}.sources`, message: 'Missing required "sources" array' });
  } else if (!sourceList) {
    errors.push({ severity: 'error', path: `${path}.sources`, message: '"sources" must be an array, or an object keyed by source id' });
  } else {
    validateSources(sourceList.entries, `${path}.sources`, sourceIds, errors, warnings, sourceList.keys);
  }

  const layerList = asEntryList(c.layers);
  if (c.layers === undefined) {
    errors.push({ severity: 'error', path: `${path}.layers`, message: 'Missing required "layers" array' });
  } else if (!layerList) {
    errors.push({ severity: 'error', path: `${path}.layers`, message: '"layers" must be an array, or an object keyed by layer id' });
  } else {
    validateLayers(layerList.entries, `${path}.layers`, sourceIds, layerIds, errors, warnings, layerList.keys);
    layerList.entries.forEach((layer, index) => {
      if (!isObject(layer)) {
        return;
      }

      const l = layer as Record<string, unknown>;
      const layerPath = entryPath(`${path}.layers`, index, layerList.keys);
      if (l.fallbackLayerId !== undefined && typeof l.fallbackLayerId !== 'string') {
        errors.push({ severity: 'error', path: `${layerPath}.fallbackLayerId`, message: '"fallbackLayerId" must be a string' });
        return;
      }

      if (typeof l.fallbackLayerId === 'string' && !layerIds.has(l.fallbackLayerId)) {
        errors.push({ severity: 'error', path: `${layerPath}.fallbackLayerId`, message: `Layer "${l.fallbackLayerId}" not found in layers` });
      }
    });
  }

  return { sourceIds, layerIds };
}

function validateMapSection(
  map: unknown,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  const path = 'map';

  if (map === undefined) {
    errors.push({ severity: 'error', path, message: 'Missing required "map" section' });
    return;
  }

  if (!isObject(map)) {
    errors.push({ severity: 'error', path, message: '"map" must be an object' });
    return;
  }

  const m = map as Record<string, unknown>;
  checkUnknownKeys(m, KNOWN_KEYS.map, path, warnings);

  // Required: center
  if (m.center === undefined) {
    errors.push({ severity: 'error', path: `${path}.center`, message: 'Missing required "center"' });
  } else if (!isCoordinate(m.center)) {
    errors.push({
      severity: 'error',
      path: `${path}.center`,
      message: '"center" must be [longitude, latitude] array with valid values',
    });
  }

  // Required: zoom
  if (m.zoom === undefined) {
    errors.push({ severity: 'error', path: `${path}.zoom`, message: 'Missing required "zoom"' });
  } else if (typeof m.zoom !== 'number' || m.zoom < 0 || m.zoom > 24) {
    errors.push({
      severity: 'error',
      path: `${path}.zoom`,
      message: '"zoom" must be a number between 0 and 24',
    });
  }

  // Required: type
  if (m.type === undefined) {
    errors.push({ severity: 'error', path: `${path}.type`, message: 'Missing required "type"' });
  } else if (!VALID_MAP_TYPES.includes(m.type as string)) {
    errors.push({
      severity: 'error',
      path: `${path}.type`,
      message: `"type" must be one of: ${VALID_MAP_TYPES.join(', ')}`,
    });
  }

  if (m.minZoom !== undefined && (typeof m.minZoom !== 'number' || m.minZoom < 0 || m.minZoom > 24)) {
    errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" must be a number between 0 and 24' });
  } else if (m.minZoom !== undefined) {
    warnings.push({ severity: 'warning', path: `${path}.minZoom`, message: '"map.minZoom" is deprecated; use "runtimeMap.minZoom"' });
  }
  if (m.maxZoom !== undefined && (typeof m.maxZoom !== 'number' || m.maxZoom < 0 || m.maxZoom > 24)) {
    errors.push({ severity: 'error', path: `${path}.maxZoom`, message: '"maxZoom" must be a number between 0 and 24' });
  } else if (m.maxZoom !== undefined) {
    warnings.push({ severity: 'warning', path: `${path}.maxZoom`, message: '"map.maxZoom" is deprecated; use "runtimeMap.maxZoom"' });
  }
  if (
    typeof m.minZoom === 'number' &&
    typeof m.maxZoom === 'number' &&
    m.minZoom > m.maxZoom
  ) {
    errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" cannot be greater than "maxZoom"' });
  }

  if (m.minPitch !== undefined && (typeof m.minPitch !== 'number' || m.minPitch < 0 || m.minPitch > 85)) {
    errors.push({ severity: 'error', path: `${path}.minPitch`, message: '"minPitch" must be a number between 0 and 85' });
  } else if (m.minPitch !== undefined) {
    warnings.push({ severity: 'warning', path: `${path}.minPitch`, message: '"map.minPitch" is deprecated; use "runtimeMap.minPitch"' });
  }
  if (m.maxPitch !== undefined && (typeof m.maxPitch !== 'number' || m.maxPitch < 0 || m.maxPitch > 85)) {
    errors.push({ severity: 'error', path: `${path}.maxPitch`, message: '"maxPitch" must be a number between 0 and 85' });
  } else if (m.maxPitch !== undefined) {
    warnings.push({ severity: 'warning', path: `${path}.maxPitch`, message: '"map.maxPitch" is deprecated; use "runtimeMap.maxPitch"' });
  }
  if (
    typeof m.minPitch === 'number' &&
    typeof m.maxPitch === 'number' &&
    m.minPitch > m.maxPitch
  ) {
    errors.push({ severity: 'error', path: `${path}.minPitch`, message: '"minPitch" cannot be greater than "maxPitch"' });
  }
}

function validateRuntimeMapSection(
  runtimeMap: unknown,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  const path = 'runtimeMap';

  if (runtimeMap === undefined) {
    return;
  }

  if (!isObject(runtimeMap)) {
    errors.push({ severity: 'error', path, message: '"runtimeMap" must be an object' });
    return;
  }

  const r = runtimeMap as Record<string, unknown>;
  checkUnknownKeys(r, KNOWN_KEYS.runtimeMap, path, warnings);

  if (r.minZoom !== undefined && (typeof r.minZoom !== 'number' || r.minZoom < 0 || r.minZoom > 24)) {
    errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" must be a number between 0 and 24' });
  }

  if (r.maxZoom !== undefined && (typeof r.maxZoom !== 'number' || r.maxZoom < 0 || r.maxZoom > 24)) {
    errors.push({ severity: 'error', path: `${path}.maxZoom`, message: '"maxZoom" must be a number between 0 and 24' });
  }

  if (
    typeof r.minZoom === 'number' &&
    typeof r.maxZoom === 'number' &&
    r.minZoom > r.maxZoom
  ) {
    errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" cannot be greater than "maxZoom"' });
  }

  if (r.minPitch !== undefined && (typeof r.minPitch !== 'number' || r.minPitch < 0 || r.minPitch > 85)) {
    errors.push({ severity: 'error', path: `${path}.minPitch`, message: '"minPitch" must be a number between 0 and 85' });
  }

  if (r.maxPitch !== undefined && (typeof r.maxPitch !== 'number' || r.maxPitch < 0 || r.maxPitch > 85)) {
    errors.push({ severity: 'error', path: `${path}.maxPitch`, message: '"maxPitch" must be a number between 0 and 85' });
  }

  if (
    typeof r.minPitch === 'number' &&
    typeof r.maxPitch === 'number' &&
    r.minPitch > r.maxPitch
  ) {
    errors.push({ severity: 'error', path: `${path}.minPitch`, message: '"minPitch" cannot be greater than "maxPitch"' });
  }

  if (r.maxBounds !== undefined) {
    const b = r.maxBounds;
    if (!Array.isArray(b) || b.length !== 4 || b.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      errors.push({ severity: 'error', path: `${path}.maxBounds`, message: '"maxBounds" must be [west, south, east, north] — an array of 4 numbers (lon/lat degrees)' });
    } else {
      const [west, south, east, north] = b as [number, number, number, number];
      if (west >= east) {
        errors.push({ severity: 'error', path: `${path}.maxBounds`, message: '"maxBounds" west must be less than east (antimeridian-crossing boxes are not supported)' });
      }
      if (south >= north) {
        errors.push({ severity: 'error', path: `${path}.maxBounds`, message: '"maxBounds" south must be less than north' });
      }
      if (south < -90 || north > 90) {
        errors.push({ severity: 'error', path: `${path}.maxBounds`, message: '"maxBounds" latitudes must be within [-90, 90]' });
      }
      if (west < -180 || east > 180) {
        warnings.push({ severity: 'warning', path: `${path}.maxBounds`, message: '"maxBounds" longitudes outside [-180, 180]' });
      }
    }
  }
}

function validateCatalogSection(
  catalog: unknown,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): { sourceIds: Set<string>; layerIds: Set<string> } {
  const path = 'catalog';
  const sourceIds = new Set<string>();
  const layerIds = new Set<string>();

  if (catalog === undefined) {
    errors.push({ severity: 'error', path, message: 'Missing required "catalog" section' });
    return { sourceIds, layerIds };
  }

  if (!isObject(catalog)) {
    errors.push({ severity: 'error', path, message: '"catalog" must be an object' });
    return { sourceIds, layerIds };
  }

  const c = catalog as Record<string, unknown>;
  checkUnknownKeys(c, KNOWN_KEYS.catalog, path, warnings);

  // Validate sources first (needed for layer cross-reference)
  if (c.sources === undefined) {
    errors.push({ severity: 'error', path: `${path}.sources`, message: 'Missing required "sources" array' });
  } else if (!Array.isArray(c.sources)) {
    errors.push({ severity: 'error', path: `${path}.sources`, message: '"sources" must be an array' });
  } else {
    validateSources(c.sources, `${path}.sources`, sourceIds, errors, warnings);
  }

  // Validate layers (cross-references sources)
  if (c.layers === undefined) {
    errors.push({ severity: 'error', path: `${path}.layers`, message: 'Missing required "layers" array' });
  } else if (!Array.isArray(c.layers)) {
    errors.push({ severity: 'error', path: `${path}.layers`, message: '"layers" must be an array' });
  } else {
    validateLayers(c.layers, `${path}.layers`, sourceIds, layerIds, errors, warnings);

    // Validate layer-level fallback references after collecting all layer ids.
    c.layers.forEach((layer, index) => {
      if (!isObject(layer)) {
        return;
      }

      const l = layer as Record<string, unknown>;
      const layerPath = `${path}.layers[${index}]`;
      if (l.fallbackLayerId !== undefined && typeof l.fallbackLayerId !== 'string') {
        errors.push({ severity: 'error', path: `${layerPath}.fallbackLayerId`, message: '"fallbackLayerId" must be a string' });
        return;
      }

      if (typeof l.fallbackLayerId === 'string' && !layerIds.has(l.fallbackLayerId)) {
        errors.push({ severity: 'error', path: `${layerPath}.fallbackLayerId`, message: `Layer "${l.fallbackLayerId}" not found in layers` });
      }
    });
  }

  // Validate tree (cross-references layers)
  if (c.tree === undefined) {
    errors.push({ severity: 'error', path: `${path}.tree`, message: 'Missing required "tree" array' });
  } else if (!Array.isArray(c.tree)) {
    errors.push({ severity: 'error', path: `${path}.tree`, message: '"tree" must be an array' });
  } else {
    validateTree(c.tree, `${path}.tree`, layerIds, errors, warnings);
  }

  return { sourceIds, layerIds };
}

function validateStateSection(
  state: unknown,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  const path = 'state';
  if (state === undefined) {
    return;
  }

  if (!isObject(state)) {
    errors.push({ severity: 'error', path, message: '"state" must be an object' });
    return;
  }

  const s = state as Record<string, unknown>;
  checkUnknownKeys(s, KNOWN_KEYS.state, path, warnings);

  if (s.activeBackground !== undefined && typeof s.activeBackground !== 'string') {
    errors.push({ severity: 'error', path: `${path}.activeBackground`, message: '"activeBackground" must be a string' });
  }

  if (s.activeLayers === undefined) {
    // continue to validate activeExclusiveLayers below
  } else if (!Array.isArray(s.activeLayers)) {
    errors.push({ severity: 'error', path: `${path}.activeLayers`, message: '"activeLayers" must be an array' });
  } else {
    s.activeLayers.forEach((entry, index) => {
      const entryPath = `${path}.activeLayers[${index}]`;

      if (typeof entry === 'string') {
        if (!layerIds.has(entry)) {
          errors.push({ severity: 'error', path: entryPath, message: `Layer "${entry}" not found in layers` });
        }
        return;
      }

      if (!isObject(entry)) {
        errors.push({ severity: 'error', path: entryPath, message: 'Active layer entry must be a string ref or object' });
        return;
      }

      const e = entry as Record<string, unknown>;
      checkUnknownKeys(e, KNOWN_KEYS.stateLayer, entryPath, warnings);

      const ref = typeof e.ref === 'string'
        ? e.ref
        : (typeof e.layerId === 'string' ? e.layerId : null);

      if (ref && !layerIds.has(ref)) {
        errors.push({ severity: 'error', path: `${entryPath}.ref`, message: `Layer "${ref}" not found in layers` });
      }

      if (e.visible !== undefined && typeof e.visible !== 'boolean') {
        errors.push({ severity: 'error', path: `${entryPath}.visible`, message: '"visible" must be a boolean' });
      }
    });
  }

  if (s.activeExclusiveLayers !== undefined) {
    if (!isObject(s.activeExclusiveLayers)) {
      errors.push({ severity: 'error', path: `${path}.activeExclusiveLayers`, message: '"activeExclusiveLayers" must be an object' });
    } else {
      Object.entries(s.activeExclusiveLayers).forEach(([groupId, layerId]) => {
        const groupPath = `${path}.activeExclusiveLayers.${groupId}`;
        if (typeof layerId !== 'string' || layerId.length === 0) {
          errors.push({ severity: 'error', path: groupPath, message: 'Exclusive group value must be a non-empty layer id string' });
          return;
        }
        if (!layerIds.has(layerId)) {
          errors.push({ severity: 'error', path: groupPath, message: `Layer "${layerId}" not found in layers` });
        }
      });
    }
  }
}

function validateSources(
  sources: unknown[],
  basePath: string,
  sourceIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[],
  keys?: string[]
): void {
  sources.forEach((source, index) => {
    const path = entryPath(basePath, index, keys);

    if (!isObject(source)) {
      errors.push({ severity: 'error', path, message: 'Source must be an object' });
      return;
    }

    const s = source as Record<string, unknown>;

    // Required: id
    if (typeof s.id !== 'string' || s.id.length === 0) {
      errors.push({ severity: 'error', path: `${path}.id`, message: 'Source must have a non-empty string "id"' });
    } else {
      if (sourceIds.has(s.id)) {
        errors.push({ severity: 'error', path: `${path}.id`, message: `Duplicate source ID: "${s.id}"` });
      }
      sourceIds.add(s.id);
    }

    // Required: type
    if (!VALID_SOURCE_TYPES.includes(s.type as string)) {
      errors.push({
        severity: 'error',
        path: `${path}.type`,
        message: `Source "type" must be one of: ${VALID_SOURCE_TYPES.join(', ')}`,
      });
      return;
    }

    // Type-specific validation
    const knownKeys = [...KNOWN_KEYS.sourceBase];

    if (s.type === 'raster') {
      knownKeys.push(...KNOWN_KEYS.sourceRaster);
      const hasStringUrl = typeof s.url === 'string' && s.url.length > 0;
      const nonEmptyStrings = (value: unknown): boolean => Array.isArray(value)
        && value.length > 0
        && value.every((entry) => typeof entry === 'string' && entry.length > 0);
      const hasUrlArray = nonEmptyStrings(s.url);
      // A raw config file spells tile templates `tiles` (the MapLibre spelling);
      // the loader rewrites that to `url` before handing sources to components.
      // Both are therefore valid input, and demanding `url` fails a config the
      // app loads perfectly well.
      const hasTiles = nonEmptyStrings(s.tiles);
      if (!hasStringUrl && !hasUrlArray && !hasTiles) {
        errors.push({ severity: 'error', path: `${path}.url`, message: 'Raster source requires a non-empty "url" (string or string array) or "tiles" array' });
      }
      validateReprojectSource(s, path, errors, warnings);
      if (s.service !== undefined && !VALID_RASTER_SERVICES.includes(s.service as string)) {
        errors.push({
          severity: 'error',
          path: `${path}.service`,
          message: `Raster "service" must be one of: ${VALID_RASTER_SERVICES.join(', ')}`,
        });
      }
      if (s.tileSize !== undefined && (typeof s.tileSize !== 'number' || s.tileSize <= 0)) {
        errors.push({ severity: 'error', path: `${path}.tileSize`, message: '"tileSize" must be a positive number' });
      }

      if (s.minZoom !== undefined) {
        errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" is not supported; use "minzoom" (Mapbox/MapLibre style spec)' });
      }
      if (s.maxZoom !== undefined) {
        errors.push({ severity: 'error', path: `${path}.maxZoom`, message: '"maxZoom" is not supported; use "maxzoom" (Mapbox/MapLibre style spec)' });
      }
      const minZoom = s.minzoom;
      const maxZoom = s.maxzoom;
      if (minZoom !== undefined && (typeof minZoom !== 'number' || minZoom > 24)) {
        errors.push({ severity: 'error', path: `${path}.minzoom`, message: '"minzoom" must be a number not greater than 24' });
      }
      if (maxZoom !== undefined && (typeof maxZoom !== 'number' || maxZoom < 0 || maxZoom > 24)) {
        errors.push({ severity: 'error', path: `${path}.maxzoom`, message: '"maxzoom" must be a number between 0 and 24' });
      }
      if (typeof minZoom === 'number' && typeof maxZoom === 'number' && minZoom > maxZoom) {
        errors.push({ severity: 'error', path: `${path}.minzoom`, message: '"minzoom" cannot be greater than "maxzoom"' });
      }
    } else if (s.type === 'geojson') {
      knownKeys.push(...KNOWN_KEYS.sourceGeojson);
      if (s.data === undefined) {
        errors.push({ severity: 'error', path: `${path}.data`, message: 'GeoJSON source requires "data"' });
      } else if (typeof s.data !== 'string' && !isObject(s.data)) {
        errors.push({ severity: 'error', path: `${path}.data`, message: '"data" must be a URL string or GeoJSON object' });
      }
    } else if (s.type === 'vector') {
      knownKeys.push(...KNOWN_KEYS.sourceVector);
      const hasUrl = typeof s.url === 'string' && s.url.length > 0;
      const hasTiles = Array.isArray(s.tiles) && s.tiles.length > 0;
      if (!hasUrl && !hasTiles) {
        errors.push({ severity: 'error', path: `${path}.url`, message: 'Vector source requires a "url" or "tiles"' });
      }
    } else if (s.type === 'raster-dem') {
      knownKeys.push(...KNOWN_KEYS.sourceRasterDem);
      const hasTiles = Array.isArray(s.tiles) && s.tiles.length > 0 && s.tiles.every((entry) => typeof entry === 'string' && entry.length > 0);
      // A url is a TileJSON, or a `cog://<file>#dem` elevation model.
      const hasUrl = typeof s.url === 'string' && s.url.length > 0;
      if (!hasTiles && !hasUrl) {
        errors.push({ severity: 'error', path: `${path}.tiles`, message: 'Raster-dem source requires a non-empty "tiles" string array or a "url"' });
      }
    }

    checkUnknownKeys(s, knownKeys, path, warnings);

    // Warning for missing attribution. A portolan:// source carries its own: the
    // collection names its producer and licence, and webmapx reads them from there.
    const selfAttributing = typeof s.url === 'string' && s.url.startsWith('portolan://');
    if (s.attribution === undefined && !selfAttributing) {
      warnings.push({ severity: 'warning', path, message: 'Source is missing "attribution"' });
    }
  });
}

/**
 * A `reproject://` raster: the url must name its TileMatrixSet, and the source
 * should carry `bounds`, since that is the only thing that keeps an engine from
 * requesting tiles for every view — the grid of a TMS usually spans far more
 * than the data (topotijdreis's origin lies 30 000 km west of Amersfoort).
 */
function validateReprojectSource(
  s: Record<string, unknown>,
  path: string,
  errors: ValidationMessage[],
  warnings: ValidationMessage[],
): void {
  // `url` and `tiles` may both be present (the loader copies `tiles` into `url`): count each url once.
  const urls = new Set([s.url, s.tiles].flatMap((value) => (Array.isArray(value) ? value : [value])));
  const reproject = [...urls].filter((url): url is string => isReprojectUrl(url));
  if (reproject.length === 0) return;
  for (const url of reproject) {
    const target = parseReprojectUrl(url);
    if (!target) {
      errors.push({ severity: 'error', path: `${path}.tiles`, message: `"${url}" must name its tile matrix set: reproject://<tile url>#tms=<TileMatrixSet id or url>[&maxlevel=<id>]` });
    } else if (!/\{z\}/.test(target.template) || !/\{x\}/.test(target.template) || !/\{y\}/.test(target.template)) {
      errors.push({ severity: 'error', path: `${path}.tiles`, message: `The tile url inside "${url}" needs {z}, {x} and {y} (in the source grid)` });
    }
  }
  if (reproject.length > 1) {
    warnings.push({ severity: 'warning', path: `${path}.tiles`, message: 'Only the first reproject:// url is used' });
  }
  if (s.bounds === undefined) {
    warnings.push({ severity: 'warning', path: `${path}.bounds`, message: 'A reproject:// source without "bounds" requests tiles for every view, also where it has no data' });
  }
}

function validateLayers(
  layers: unknown[],
  basePath: string,
  sourceIds: Set<string>,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[],
  keys?: string[]
): void {
  layers.forEach((layer, index) => {
    const path = entryPath(basePath, index, keys);

    if (!isObject(layer)) {
      errors.push({ severity: 'error', path, message: 'Layer must be an object' });
      return;
    }

    const l = layer as Record<string, unknown>;
    const allowedKeys = l.type === 'style' ? [...KNOWN_KEYS.layer, 'attribution', 'version'] : KNOWN_KEYS.layer;
    checkUnknownKeys(l, allowedKeys, path, warnings);

    // Required: id
    if (typeof l.id !== 'string' || l.id.length === 0) {
      errors.push({ severity: 'error', path: `${path}.id`, message: 'Layer must have a non-empty string "id"' });
    } else {
      if (layerIds.has(l.id)) {
        errors.push({ severity: 'error', path: `${path}.id`, message: `Duplicate layer ID: "${l.id}"` });
      }
      layerIds.add(l.id);
    }

    // Validate type-specific fields
    const layerType = l.type;
    if (layerType === 'allmaps') {
      if (typeof l.annotation !== 'string' || l.annotation.length === 0) {
        errors.push({ severity: 'error', path: `${path}.annotation`, message: 'Allmaps layer must have an "annotation" URL' });
      }
    } else if (layerType === 'style') {
      if (Array.isArray(l.layers) && l.layers.length > 0) {
        // A composite layer carries its own `sources` map, and its sublayers
        // name those, not only the config's top-level sources — that is the
        // whole point of the container (inlineLayerSources resolves them into
        // the spec before an engine sees it). Checking sublayers against the
        // top-level sources alone reports every self-contained composite layer
        // as broken: 122 such errors on nl.json, all of them wrong.
        const localSources = isObject(l.sources) ? Object.keys(l.sources as Record<string, unknown>) : [];
        const visibleSources = localSources.length > 0
          ? new Set([...sourceIds, ...localSources])
          : sourceIds;
        validateLayerset(l.layers, `${path}.layers`, visibleSources, errors, warnings);
      }
    } else if (typeof layerType === 'string' && VALID_LAYER_TYPES.includes(layerType)) {
      // A background layer paints a flat colour and has no data behind it, so
      // asking for a source is wrong here — as it already is for a background
      // sublayer inside a composite layer.
      if (typeof l.source !== 'string' && layerType !== 'background') {
        warnings.push({ severity: 'warning', path: `${path}.source`, message: 'Standard layer should have a "source"' });
      }
    } else if (layerType !== undefined) {
      errors.push({ severity: 'error', path: `${path}.type`, message: `Unknown layer type: "${layerType}"` });
    }
  });
}

function validateLayerset(
  layerset: unknown[],
  basePath: string,
  sourceIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  layerset.forEach((styleLayer, index) => {
    const path = `${basePath}[${index}]`;

    if (!isObject(styleLayer)) {
      errors.push({ severity: 'error', path, message: 'Style layer must be an object' });
      return;
    }

    const sl = styleLayer as Record<string, unknown>;
    checkUnknownKeys(sl, KNOWN_KEYS.styleLayer, path, warnings);

    if (sl.minZoom !== undefined) {
      errors.push({ severity: 'error', path: `${path}.minZoom`, message: '"minZoom" is not supported; use "minzoom" (Mapbox/MapLibre style spec)' });
    }
    if (sl.maxZoom !== undefined) {
      errors.push({ severity: 'error', path: `${path}.maxZoom`, message: '"maxZoom" is not supported; use "maxzoom" (Mapbox/MapLibre style spec)' });
    }

    // Required: type
    if (!VALID_LAYER_TYPES.includes(sl.type as string)) {
      errors.push({
        severity: 'error',
        path: `${path}.type`,
        message: `Style layer "type" must be one of: ${VALID_LAYER_TYPES.join(', ')}`,
      });
    }

    // Required: source
    if (sl.type === 'background') {
      return;
    }

    if (typeof sl.source !== 'string' || sl.source.length === 0) {
      errors.push({ severity: 'error', path: `${path}.source`, message: 'Style layer must have a "source"' });
    } else if (!sourceIds.has(sl.source)) {
      errors.push({
        severity: 'error',
        path: `${path}.source`,
        message: `Source "${sl.source}" not found in sources`,
      });
    }

    // Optional zoom validation
    if (sl.minzoom !== undefined && (typeof sl.minzoom !== 'number' || sl.minzoom > 24)) {
      errors.push({ severity: 'error', path: `${path}.minzoom`, message: '"minzoom" must be a number not greater than 24' });
    }
    if (sl.maxzoom !== undefined && (typeof sl.maxzoom !== 'number' || sl.maxzoom < 0 || sl.maxzoom > 24)) {
      errors.push({ severity: 'error', path: `${path}.maxzoom`, message: '"maxzoom" must be a number between 0 and 24' });
    }
  });
}

function validateTree(
  tree: unknown[],
  basePath: string,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  tree.forEach((node, index) => {
    validateTreeNode(node, `${basePath}[${index}]`, layerIds, errors, warnings);
  });
}

const CAPABILITIES_NODE_TYPES = ['getcapabilities', 'capabilities'];
const SOURCE_NODE_TYPES = [...CAPABILITIES_NODE_TYPES, 'portolan'];
const SOURCE_NODE_KEYS = ['url', 'allowedLayers', 'deniedLayers', 'tilecacheUrl', 'load'];

function isStringOrStringArray(value: unknown): boolean {
  return typeof value === 'string' || (Array.isArray(value) && value.every((item) => typeof item === 'string'));
}

/**
 * Checks the fields of a node the layer tree fills from its `url`: the layers of
 * a WMS (`type: "getcapabilities"`) or of a Portolan catalog (`type: "portolan"`).
 * Returns whether the node is one.
 */
function validateSourceNode(
  n: Record<string, unknown>,
  path: string,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): boolean {
  if (n.type === undefined) {
    // Without the type the tree ignores these fields: say so rather than let them sit unused.
    SOURCE_NODE_KEYS.filter((key) => n[key] !== undefined).forEach((key) => {
      warnings.push({
        severity: 'warning',
        path: `${path}.${key}`,
        message: `"${key}" only applies to a node with "type": ${key === 'load' ? '"portolan"' : key === 'tilecacheUrl' ? '"getcapabilities"' : '"getcapabilities" or "portolan"'}`,
      });
    });
    return false;
  }
  if (!SOURCE_NODE_TYPES.includes(n.type as string)) {
    errors.push({
      severity: 'error',
      path: `${path}.type`,
      message: `Tree node "type" must be one of: ${SOURCE_NODE_TYPES.join(', ')}`,
    });
    return false;
  }
  const isPortolan = n.type === 'portolan';
  if (typeof n.url !== 'string' || n.url.length === 0) {
    errors.push({
      severity: 'error',
      path: `${path}.url`,
      message: isPortolan
        ? 'A portolan node needs the "url" of a catalog.json (of a library, or of a folder in it)'
        : 'A getcapabilities node needs a WMS GetCapabilities "url"',
    });
  }
  if (isPortolan && n.load !== undefined && !(PORTOLAN_LOAD_MODES as readonly unknown[]).includes(n.load)) {
    errors.push({ severity: 'error', path: `${path}.load`, message: `"load" must be one of: ${PORTOLAN_LOAD_MODES.join(', ')}` });
  }
  const unused = isPortolan ? 'tilecacheUrl' : 'load';
  if (n[unused] !== undefined) {
    warnings.push({ severity: 'warning', path: `${path}.${unused}`, message: `"${unused}" does nothing on a ${n.type as string} node` });
  }
  (['allowedLayers', 'deniedLayers', 'tilecacheUrl'] as const).forEach((key) => {
    if (n[key] !== undefined && !isStringOrStringArray(n[key])) {
      errors.push({
        severity: 'error',
        path: `${path}.${key}`,
        message: `"${key}" must be a string (comma-separated) or an array of strings`,
      });
    }
  });
  if (n.layerId !== undefined || n.children !== undefined) {
    warnings.push({
      severity: 'warning',
      path,
      message: `A ${n.type as string} node takes its layers from "url"; "layerId" and "children" are ignored`,
    });
  }
  return true;
}

function validateTreeNode(
  node: unknown,
  path: string,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  if (!isObject(node)) {
    errors.push({ severity: 'error', path, message: 'Tree node must be an object' });
    return;
  }

  const n = node as Record<string, unknown>;
  checkUnknownKeys(n, KNOWN_KEYS.treeNode, path, warnings);

  // Separator nodes only need a label
  if (n.separator === true) {
    if (typeof n.label !== 'string' || n.label.length === 0) {
      errors.push({ severity: 'error', path: `${path}.label`, message: 'Separator node must have a non-empty "label"' });
    }
    return;
  }

  const fillsItself = validateSourceNode(n, path, errors, warnings);

  // Label required on group nodes (no layerId fallback); optional on leaf nodes,
  // and on a node filled from its url, which falls back to the catalog's title or the url.
  const isLeaf = typeof n.layerId === 'string' && n.layerId.length > 0;
  if (!isLeaf && !fillsItself && (typeof n.label !== 'string' || n.label.length === 0)) {
    errors.push({ severity: 'error', path: `${path}.label`, message: 'Tree node must have a non-empty "label"' });
  }

  const hasLayerId = n.layerId !== undefined;
  const hasChildren = n.children !== undefined;

  // A node should be either a leaf (layerId) or a group (children), not both
  if (hasLayerId && hasChildren) {
    warnings.push({
      severity: 'warning',
      path,
      message: 'Tree node has both "layerId" and "children" - consider separating leaf and group nodes',
    });
  }

  // Validate layerId reference
  if (hasLayerId) {
    if (typeof n.layerId !== 'string') {
      errors.push({ severity: 'error', path: `${path}.layerId`, message: '"layerId" must be a string' });
    } else if (!layerIds.has(n.layerId)) {
      errors.push({
        severity: 'error',
        path: `${path}.layerId`,
        message: `Layer "${n.layerId}" not found in layers`,
      });
    }
  }

  // Validate children recursively
  if (hasChildren) {
    if (!Array.isArray(n.children)) {
      errors.push({ severity: 'error', path: `${path}.children`, message: '"children" must be an array' });
    } else {
      n.children.forEach((child, index) => {
        validateTreeNode(child, `${path}.children[${index}]`, layerIds, errors, warnings);
      });
    }
  }

  // Validate boolean properties
  if (n.checked !== undefined && typeof n.checked !== 'boolean') {
    errors.push({ severity: 'error', path: `${path}.checked`, message: '"checked" must be a boolean' });
  }
  if (n.expanded !== undefined && typeof n.expanded !== 'boolean') {
    errors.push({ severity: 'error', path: `${path}.expanded`, message: '"expanded" must be a boolean' });
  }

  if (n.selectionMode !== undefined && !VALID_TREE_SELECTION_MODES.includes(n.selectionMode as string)) {
    errors.push({
      severity: 'error',
      path: `${path}.selectionMode`,
      message: `"selectionMode" must be one of: ${VALID_TREE_SELECTION_MODES.join(', ')}`,
    });
  }

  if (n.selectionGroup !== undefined && typeof n.selectionGroup !== 'string') {
    errors.push({ severity: 'error', path: `${path}.selectionGroup`, message: '"selectionGroup" must be a string' });
  }

  if (n.allowNone !== undefined && typeof n.allowNone !== 'boolean') {
    errors.push({ severity: 'error', path: `${path}.allowNone`, message: '"allowNone" must be a boolean' });
  }

  if (n.stackOrder !== undefined && (typeof n.stackOrder !== 'number' || !Number.isFinite(n.stackOrder))) {
    errors.push({ severity: 'error', path: `${path}.stackOrder`, message: '"stackOrder" must be a finite number' });
  }

  if (n.selectionMode === 'single' && !hasChildren) {
    warnings.push({
      severity: 'warning',
      path: `${path}.selectionMode`,
      message: '"selectionMode: single" is typically used on group nodes with children',
    });
  }

  if (n.allowNone !== undefined && n.selectionMode !== 'single') {
    warnings.push({
      severity: 'warning',
      path: `${path}.allowNone`,
      message: '"allowNone" only applies when "selectionMode" is "single"',
    });
  }
}

function validateToolsSection(
  tools: unknown,
  path: string,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  if (!isObject(tools)) {
    warnings.push({ severity: 'warning', path, message: '"tools" should be an object' });
    return;
  }

  const t = tools as Record<string, unknown>;

  Object.entries(t).forEach(([toolName, toolConfig]) => {
    const toolPath = `${path}.${toolName}`;
    if (!isObject(toolConfig)) {
      warnings.push({ severity: 'warning', path: toolPath, message: 'Tool config should be an object' });
      return;
    }
    const tc = toolConfig as Record<string, unknown>;
    if (tc.enabled === undefined) {
      warnings.push({ severity: 'warning', path: toolPath, message: 'Tool config is missing "enabled" property' });
    } else if (typeof tc.enabled !== 'boolean') {
      warnings.push({ severity: 'warning', path: `${toolPath}.enabled`, message: '"enabled" should be a boolean' });
    }

    validateToolMetadata(tc, toolPath, warnings);

    if (tc.type === 'toolbar') {
      if (tc.labels !== undefined && typeof tc.labels !== 'boolean') {
        warnings.push({ severity: 'warning', path: `${toolPath}.labels`, message: '"labels" should be true or false' });
      }
      validateToolItems(tc.items, `${toolPath}.items`, warnings);
    } else {
      validateToolName(toolName, toolPath, 'section', warnings);
    }

    if (Array.isArray(tc.items)) {
      tc.items.forEach((item, index) => {
        if (!isObject(item)) {
          return;
        }
        const itemPath = `${toolPath}.items[${index}]`;
        const itemRecord = item as Record<string, unknown>;
        validateToolMetadata(itemRecord, itemPath, warnings);

        if (itemRecord.type !== 'layerTree') {
          return;
        }

        if (itemRecord.catalog !== undefined) {
          warnings.push({ severity: 'warning', path: `${itemPath}.catalog`, message: '"catalog" reference is deprecated; embed "tree" in this layerTree tool item' });
        }

        if (itemRecord.tree === undefined) {
          warnings.push({ severity: 'warning', path: `${itemPath}.tree`, message: 'LayerTree tool item should define a "tree" array' });
          return;
        }

        if (!Array.isArray(itemRecord.tree)) {
          errors.push({ severity: 'error', path: `${itemPath}.tree`, message: '"tree" must be an array' });
          return;
        }

        validateTree(itemRecord.tree, `${itemPath}.tree`, layerIds, errors, warnings);
      });
    }

    if (toolName === 'search') {
      checkUnknownKeys(tc, KNOWN_KEYS.toolSearch, toolPath, warnings);

      if (tc.provider !== undefined) {
        if (typeof tc.provider !== 'string') {
          warnings.push({ severity: 'warning', path: `${toolPath}.provider`, message: '"provider" should be a string' });
        } else if (!KNOWN_SEARCH_PROVIDERS.has(tc.provider.toLowerCase())) {
          warnings.push({ severity: 'warning', path: `${toolPath}.provider`, message: `Unknown search provider "${tc.provider}"` });
        }
      }

      if (tc.attribution !== undefined && typeof tc.attribution !== 'string') {
        warnings.push({ severity: 'warning', path: `${toolPath}.attribution`, message: '"attribution" should be a string' });
      }
    }

    if (toolName === 'insetMap') {
      checkUnknownKeys(tc, KNOWN_KEYS.toolInsetMap, toolPath, warnings);

      if (tc.zoomOffset !== undefined && (typeof tc.zoomOffset !== 'number' || !Number.isFinite(tc.zoomOffset))) {
        warnings.push({ severity: 'warning', path: `${toolPath}.zoomOffset`, message: '"zoomOffset" should be a finite number' });
      }

      if (tc.baseScale !== undefined && (typeof tc.baseScale !== 'number' || !Number.isFinite(tc.baseScale) || tc.baseScale <= 0)) {
        warnings.push({ severity: 'warning', path: `${toolPath}.baseScale`, message: '"baseScale" should be a positive finite number' });
      }

      if (tc.styleUrl !== undefined && typeof tc.styleUrl !== 'string') {
        warnings.push({ severity: 'warning', path: `${toolPath}.styleUrl`, message: '"styleUrl" should be a string' });
      }

      if (tc.background !== undefined) {
        if (!isObject(tc.background)) {
          warnings.push({ severity: 'warning', path: `${toolPath}.background`, message: '"background" should be an object' });
        } else {
          const bg = tc.background as Record<string, unknown>;
          checkUnknownKeys(bg, KNOWN_KEYS.toolInsetMapBackground, `${toolPath}.background`, warnings);

          if (bg.service !== 'xyz') {
            warnings.push({ severity: 'warning', path: `${toolPath}.background.service`, message: 'Only "xyz" background service is currently supported' });
          }

          const hasUrl = typeof bg.url === 'string' && bg.url.length > 0;
          const hasTiles = Array.isArray(bg.tiles) && bg.tiles.length > 0 && bg.tiles.every((entry) => typeof entry === 'string' && entry.length > 0);

          if (!hasUrl && !hasTiles) {
            warnings.push({ severity: 'warning', path: `${toolPath}.background`, message: 'Provide either "url" or non-empty string array "tiles"' });
          }

          if (bg.url !== undefined && (typeof bg.url !== 'string' || bg.url.length === 0)) {
            warnings.push({ severity: 'warning', path: `${toolPath}.background.url`, message: '"url" should be a non-empty string when provided' });
          }

          if (bg.tiles !== undefined && !hasTiles) {
            warnings.push({ severity: 'warning', path: `${toolPath}.background.tiles`, message: '"tiles" should be a non-empty string array when provided' });
          }
          if (bg.attribution !== undefined && typeof bg.attribution !== 'string') {
            warnings.push({ severity: 'warning', path: `${toolPath}.background.attribution`, message: '"attribution" should be a string' });
          }
          if (bg.tileSize !== undefined && (typeof bg.tileSize !== 'number' || !Number.isFinite(bg.tileSize) || bg.tileSize <= 0)) {
            warnings.push({ severity: 'warning', path: `${toolPath}.background.tileSize`, message: '"tileSize" should be a positive finite number' });
          }
        }
      }
    }
  });
}

/**
 * Checks that a tool name is one this build knows.
 *
 * An unrecognised name is dropped without a word: `appendSubTools` skips a
 * toolbar item whose `type` has no element, and `buildStandalone` skips a
 * section with no standalone tag. The map still loads, just without the tool —
 * indistinguishable from a typo, and exactly what a config written for a newer
 * or older build looks like.
 *
 * A top-level section is accepted for *any* known tool, not just a standalone
 * one: a section is also where a toolbar tool's own parameters live (demo.json
 * configures `tools.search`'s provider while the button itself comes from a
 * toolbar's items), and tools read it back at runtime via `config.tools[id]`.
 *
 * These are warnings, never errors: a config naming a tool this build does not
 * have should still produce a working map.
 */
/**
 * Reports a config written against a schema this build does not know.
 *
 * Only `newer` and `invalid` say anything. A missing version is silent —
 * versioning starts at 0, so a file written before it is simply current — and
 * so is an older one, since 0 is the floor and there is nothing below it to
 * migrate from yet.
 */
function validateSchemaVersion(version: unknown, warnings: ValidationMessage[]): void {
  const status = configVersionStatus(version);

  if (status === 'invalid') {
    warnings.push({
      severity: 'warning', path: 'version',
      message: `"version" should be a number; found ${typeof version}`,
    });
    return;
  }

  if (status === 'newer') {
    warnings.push({
      severity: 'warning', path: 'version',
      message: `This config declares schema version ${String(version)}, but this build of webmapx reads version ${CONFIG_SCHEMA_VERSION} — anything newer will be ignored, and the map may be missing features the config asks for`,
    });
  }
}

/**
 * `plugins` is a list of module URLs, resolved against the config like every
 * other path in it.
 *
 * A plugin's tool ids are only known once the plugin has run, and the CLI
 * validator never runs one — so when a config has plugins, "unknown tool" gets
 * a hint that the name may be one of theirs rather than a typo.
 */
function validatePlugins(plugins: unknown, warnings: ValidationMessage[]): void {
  if (plugins === undefined) return;
  if (!Array.isArray(plugins)) {
    warnings.push({ severity: 'warning', path: 'plugins', message: '"plugins" should be an array of module URLs' });
    return;
  }
  plugins.forEach((url, i) => {
    if (typeof url !== 'string' || !url.trim()) {
      warnings.push({ severity: 'warning', path: `plugins[${i}]`, message: 'A plugin should be a non-empty module URL' });
    }
  });
  if (plugins.length === 0) return;
  for (const warning of warnings) {
    if (warning.message.startsWith('Unknown tool "')) {
      warning.message += ' (or it comes from a plugin that has not been loaded)';
    }
  }
}

function validateToolName(
  name: string,
  path: string,
  position: 'section' | 'item',
  warnings: ValidationMessage[]
): void {
  const id = canonicalToolId(name);
  const isToolbarTool = TOOL_ELEMENT_TAGS[id] !== undefined;
  const isStandalone = STANDALONE_TAGS[id] !== undefined;
  // A registered type that builds no element of its own — `spacer`, which the
  // toolbar builder turns into flexible space rather than a tool.
  const isTagless = !isToolbarTool && !isStandalone && TAGLESS_TOOL_IDS.has(id);

  if (isToolbarTool || isTagless) return;
  if (position === 'section' && isStandalone) return;

  if (position === 'item' && isStandalone) {
    warnings.push({
      severity: 'warning', path,
      message: `"${name}" is a standalone map control, so it needs its own "tools" section rather than a toolbar item — it will not appear`,
    });
    return;
  }

  warnings.push({
    severity: 'warning', path,
    message: `Unknown tool "${name}" — either a typo, or a tool this version of webmapx does not have; it will be skipped`,
  });
}

/**
 * Walks a toolbar's items, and the items of any toolbox or menu nested inside
 * them, to any depth — the same tree `appendSubTools` builds from.
 */
function validateToolItems(
  items: unknown,
  path: string,
  warnings: ValidationMessage[]
): void {
  if (!Array.isArray(items)) return;

  items.forEach((item, index) => {
    if (!isObject(item)) return;
    const itemPath = `${path}[${index}]`;
    const record = item as Record<string, unknown>;
    const type = record.type;

    if (type === undefined) {
      warnings.push({
        severity: 'warning', path: `${itemPath}.type`,
        message: 'Toolbar item is missing "type", which is what decides the tool it builds — it will be skipped',
      });
      return;
    }
    if (typeof type !== 'string') {
      warnings.push({ severity: 'warning', path: `${itemPath}.type`, message: '"type" should be a string' });
      return;
    }

    if (record.color !== undefined && (typeof record.color !== 'string' || record.color.trim() === '')) {
      warnings.push({
        severity: 'warning', path: `${itemPath}.color`,
        message: `"color" should be a palette name (${TOOL_PALETTE.join(', ')}) or a CSS colour — the default colour is used instead`,
      });
    }

    if (SUBTOOL_CONTAINER_TYPES.has(canonicalToolId(type))) {
      validateToolItems(record.items, `${itemPath}.items`, warnings);
      return;
    }

    validateToolName(type, `${itemPath}.type`, 'item', warnings);
  });
}

/**
 * `ui.style` / `ui.theme`: the config author's default appearance. Warnings
 * only — an unknown value falls back to the default and the map still works.
 */
function validateUiSection(ui: unknown, warnings: ValidationMessage[]): void {
  if (ui === undefined) return;
  if (!isObject(ui)) {
    warnings.push({ severity: 'warning', path: 'ui', message: '"ui" should be an object, e.g. { "style": "classroom", "theme": "auto" }' });
    return;
  }
  const record = ui as Record<string, unknown>;
  checkUnknownKeys(record, ['style', 'theme', 'palette', 'font'], 'ui', warnings);
  if (record.palette !== undefined && !isUiPalette(record.palette)) {
    warnings.push({ severity: 'warning', path: 'ui.palette', message: `Unknown palette ${JSON.stringify(record.palette)}; expected one of ${UI_PALETTE_VALUES.join(', ')} — "default" is used instead` });
  }
  if (record.font !== undefined && !isUiFont(record.font)) {
    warnings.push({ severity: 'warning', path: 'ui.font', message: `Unknown font ${JSON.stringify(record.font)}; expected one of ${UI_FONT_VALUES.join(', ')} — the style's own font is used instead` });
  }
  if (record.style !== undefined && !isUiStyle(record.style)) {
    warnings.push({ severity: 'warning', path: 'ui.style', message: `Unknown style ${JSON.stringify(record.style)}; expected one of ${UI_STYLE_VALUES.join(', ')} — "atlas" is used instead` });
  }
  if (record.theme !== undefined && !isUiTheme(record.theme)) {
    warnings.push({ severity: 'warning', path: 'ui.theme', message: `Unknown theme ${JSON.stringify(record.theme)}; expected one of ${UI_THEME_VALUES.join(', ')} — "auto" is used instead` });
  }
}

function validateToolMetadata(
  config: Record<string, unknown>,
  path: string,
  warnings: ValidationMessage[]
): void {
  if (config.label !== undefined && typeof config.label !== 'string') {
    warnings.push({ severity: 'warning', path: `${path}.label`, message: '"label" should be a string' });
  }
  if (config.title !== undefined && typeof config.title !== 'string') {
    warnings.push({ severity: 'warning', path: `${path}.title`, message: '"title" should be a string' });
  }
  validateToolIcon(config.icon, `${path}.icon`, warnings);
}

function validateToolIcon(
  icon: unknown,
  path: string,
  warnings: ValidationMessage[]
): void {
  if (icon === undefined) return;

  if (typeof icon === 'string') {
    if (icon.trim().length === 0) {
      warnings.push({ severity: 'warning', path, message: '"icon" should not be an empty string' });
    }
    return;
  }

  if (!isObject(icon)) {
    warnings.push({ severity: 'warning', path, message: '"icon" should be a string or an object with "name", "library", or "src"' });
    return;
  }

  const iconRecord = icon as Record<string, unknown>;
  if (iconRecord.name !== undefined && typeof iconRecord.name !== 'string') {
    warnings.push({ severity: 'warning', path: `${path}.name`, message: '"name" should be a string' });
  }
  if (iconRecord.library !== undefined && typeof iconRecord.library !== 'string') {
    warnings.push({ severity: 'warning', path: `${path}.library`, message: '"library" should be a string' });
  }
  if (iconRecord.src !== undefined && typeof iconRecord.src !== 'string') {
    warnings.push({ severity: 'warning', path: `${path}.src`, message: '"src" should be a string' });
  }
  if (iconRecord.name === undefined && iconRecord.src === undefined) {
    warnings.push({ severity: 'warning', path, message: '"icon" object should define either "name" or "src"' });
  }
}

function validateStoriesSection(
  stories: unknown,
  layerIds: Set<string>,
  errors: ValidationMessage[],
  warnings: ValidationMessage[]
): void {
  const path = 'stories';
  if (!isObject(stories)) {
    errors.push({ severity: 'error', path, message: '"stories" must be an object' });
    return;
  }

  if (!Array.isArray(stories.stories)) {
    errors.push({ severity: 'error', path: `${path}.stories`, message: '"stories.stories" must be an array' });
    return;
  }

  stories.stories.forEach((story, storyIndex) => {
    const storyPath = `${path}.stories[${storyIndex}]`;
    if (!isObject(story)) {
      errors.push({ severity: 'error', path: storyPath, message: 'Story entry must be an object' });
      return;
    }
    if (typeof story.name !== 'string' || story.name.length === 0) {
      errors.push({ severity: 'error', path: `${storyPath}.name`, message: '"name" must be a non-empty string' });
    }
    if (!Array.isArray(story.chapters)) {
      errors.push({ severity: 'error', path: `${storyPath}.chapters`, message: '"chapters" must be an array' });
      return;
    }

    story.chapters.forEach((chapter, chapterIndex) => {
      const chapterPath = `${storyPath}.chapters[${chapterIndex}]`;
      if (!isObject(chapter)) {
        errors.push({ severity: 'error', path: chapterPath, message: 'Chapter entry must be an object' });
        return;
      }
      if (typeof chapter.id !== 'string' || chapter.id.length === 0) {
        errors.push({ severity: 'error', path: `${chapterPath}.id`, message: '"id" must be a non-empty string' });
      }
      if (!Array.isArray(chapter.steps)) {
        errors.push({ severity: 'error', path: `${chapterPath}.steps`, message: '"steps" must be an array' });
        return;
      }

      chapter.steps.forEach((step, stepIndex) => {
        const stepPath = `${chapterPath}.steps[${stepIndex}]`;
        if (!isObject(step)) {
          errors.push({ severity: 'error', path: stepPath, message: 'Step entry must be an object' });
          return;
        }
        if (step.html !== undefined && step.htmlUrl !== undefined) {
          warnings.push({ severity: 'warning', path: stepPath, message: '"html" and "htmlUrl" are both set; "htmlUrl" takes precedence' });
        }

        const state = step.state;
        if (!isObject(state)) {
          errors.push({ severity: 'error', path: `${stepPath}.state`, message: '"state" must be an object' });
          return;
        }
        if (!Array.isArray(state.layers)) {
          errors.push({ severity: 'error', path: `${stepPath}.state.layers`, message: '"state.layers" must be an array of layer ids' });
        } else {
          state.layers.forEach((id) => {
            if (typeof id === 'string' && !layerIds.has(id)) {
              warnings.push({ severity: 'warning', path: `${stepPath}.state.layers`, message: `Layer "${id}" not found in layers` });
            }
          });
        }
        const view = state.view;
        if (!isObject(view) || !isCoordinate(view.center) || typeof view.zoom !== 'number') {
          errors.push({ severity: 'error', path: `${stepPath}.state.view`, message: '"state.view" must be { center: [lng, lat], zoom, bearing?, pitch? }' });
        }
      });
    });
  });
}

// Helper functions

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is [number, number] {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [lon, lat] = value;
  return (
    typeof lon === 'number' &&
    typeof lat === 'number' &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

function checkUnknownKeys(
  obj: Record<string, unknown>,
  knownKeys: string[],
  path: string,
  warnings: ValidationMessage[]
): void {
  Object.keys(obj).forEach((key) => {
    if (!knownKeys.includes(key)) {
      warnings.push({
        severity: 'warning',
        path: path ? `${path}.${key}` : key,
        message: `Unknown key "${key}"`,
      });
    }
  });
}

/**
 * Formats validation results as a human-readable string.
 */
export function formatValidationResult(result: ValidationResult): string {
  const lines: string[] = [];

  if (result.valid) {
    lines.push('✓ Configuration is valid');
  } else {
    lines.push('✗ Configuration has errors');
  }

  if (result.errors.length > 0) {
    lines.push(`\nErrors (${result.errors.length}):`);
    result.errors.forEach((e) => {
      lines.push(`  [ERROR] ${e.path}: ${e.message}`);
    });
  }

  if (result.warnings.length > 0) {
    lines.push(`\nWarnings (${result.warnings.length}):`);
    result.warnings.forEach((w) => {
      lines.push(`  [WARN]  ${w.path}: ${w.message}`);
    });
  }

  return lines.join('\n');
}
