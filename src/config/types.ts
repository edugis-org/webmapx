// src/config/types.ts
// TypeScript types for WebMapX configuration files

export type MapAdapterType = 'maplibre' | 'openlayers' | 'leaflet' | 'cesium';

export interface MapStyle {
  version?: number;
  name?: string;
  sources?: Record<string, MapStyleSource>;
  layers?: MapStyleLayer[];
  glyphs?: string;
  sprite?: string;
}

export interface MapStyleSource {
  type: 'raster' | 'vector' | 'geojson' | 'image' | 'video';
  tiles?: string[];
  url?: string;
  data?: string | GeoJSON.FeatureCollection | GeoJSON.Feature;
  tileSize?: number;
  attribution?: string;
  minzoom?: number;
  maxzoom?: number;
  bounds?: [number, number, number, number];
  scheme?: 'xyz' | 'tms';
}

export interface MapStyleLayer {
  id: string;
  type: 'raster' | 'fill' | 'line' | 'circle' | 'symbol' | 'background' | 'fill-extrusion';
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
  filter?: unknown[];
}

export interface MapConfig {
  bearing?: number;
  pitch?: number;
  projection?: string;
  label?: string;
  center: [number, number];
  zoom: number;
  maxZoom?: number;
  minZoom?: number;
  maxPitch?: number;
  minPitch?: number;
  /** Internal merge target for runtimeMap.maxBounds — configure it there. */
  maxBounds?: [number, number, number, number];
  type: MapAdapterType;
  style?: MapStyle | string;
  /**
   * Colour behind everything the map draws — any CSS colour.
   *
   * A map with no background layer shows this instead of the engine's default,
   * which is black on a Cesium globe and in the space around it, and the page's
   * own background elsewhere. A palaeogeography map has no basemap by
   * definition, so "the sea" is exactly this colour.
   */
  backgroundColor?: string;
}

export interface RuntimeMapConfig {
  maxZoom?: number;
  minZoom?: number;
  maxPitch?: number;
  minPitch?: number;
  /** Restricts panning/zoom-out to this bbox: [west, south, east, north] in lon/lat
   *  (MapLibre LngLatBoundsLike flat form). Antimeridian-crossing boxes unsupported. */
  maxBounds?: [number, number, number, number];
}

export type RasterServiceType = 'xyz' | 'wms' | 'wmts';

interface SourceConfigBase {
  id: string;
  attribution?: string;
}

interface RasterSourceConfigBase extends SourceConfigBase {
  type: 'raster';
  url: string | string[];
  tileSize?: number;
  bounds?: [number, number, number, number];
  minzoom?: number;
  maxzoom?: number;
  scheme?: 'xyz' | 'tms';
  attribution?: string;
  volatile?: boolean;
}

export interface XYZSourceConfig extends RasterSourceConfigBase {
  service: 'xyz';
}

export interface WMSSourceConfig extends RasterSourceConfigBase {
  service: 'wms';
  layers?: string;
  styles?: string;
  format?: string;
  transparent?: boolean;
  version?: string;
  crs?: string;
}

export interface WMTSSourceConfig extends RasterSourceConfigBase {
  service: 'wmts';
  layer?: string;
  style?: string;
  tileMatrixSet?: string;
  format?: string;
}

export type RasterSourceConfig = XYZSourceConfig | WMSSourceConfig | WMTSSourceConfig;

export interface GeoJSONSourceConfig extends SourceConfigBase {
  type: 'geojson';
  data: string | GeoJSON.FeatureCollection;
}

export interface VectorSourceConfig extends SourceConfigBase {
  type: 'vector';
  url?: string;
  tiles?: string[];
  minzoom?: number;
  maxzoom?: number;
}

export interface RasterDemSourceConfig extends SourceConfigBase {
  type: 'raster-dem';
  tiles: string[];
  tileSize?: number;
  encoding?: 'terrarium' | 'mapbox';
  maxzoom?: number;
}

export type SourceConfig = RasterSourceConfig | GeoJSONSourceConfig | VectorSourceConfig | RasterDemSourceConfig;

// ---------------------------------------------------------------------------
// Layer configuration — maplibre-spec-aligned with webmapx extensions
// ---------------------------------------------------------------------------

/** Known metadata fields on WebMapX layer configs. */
export interface LayerMetadata {
  /** Override the display label (falls back to title or id). */
  label?: string;
  /** Override the logical layer id used in mapLayers bookkeeping. */
  mapLayerId?: string;
  /** 'background' | 'overlay' — controls legend placement and z-order slot. */
  legendRole?: 'background' | 'overlay';
  /** Hide this layer from the legend. */
  hideFromLegend?: boolean;
  /**
   * Whether the info tool may query this layer. Absent means yes; `false`
   * skips it — for a basemap composite whose sublayers bury the answer, or a
   * service whose capabilities say it cannot be queried (which
   * `layer-discovery` records here, so no request is sent to find out again).
   * Feature info only: analysis still reads the layer's data.
   */
  queryable?: boolean;
  /** Logical source id for single-source layers. */
  sourceId?: string;
  /** Resolved GeoJSON data (set by generic loader after fetch+convert). */
  sourceData?: GeoJSON.FeatureCollection;
  /** Render layer type inferred from sub-layers (fill, line, circle, …). */
  layerType?: string;
  /** Paint properties forwarded to legend rendering. */
  paint?: Record<string, unknown>;
  /** Sub-layer specs for composite style layers (used by legend). */
  sublayers?: unknown[];
  /** Remote style URL used to expand a style-backed composite layer. */
  styleUrl?: string;
  /** Sprite URL resolved from the remote style document. */
  styleSpriteUrl?: string;
  /** Glyphs URL resolved from the remote style document. */
  styleGlyphsUrl?: string;
  /** Single-selection group key (resolved at add-layer time). */
  singleSelectionGroupKey?: string;
  /** Catalog selection group. */
  selectionGroup?: string;
  /** Layer tree group label. */
  group?: string;
  /** URL to a legend image for this layer (shown in the legend panel). */
  legendurl?: string;
  /** URL template for querying feature info on click (WMS, WMTS, XYZ, or custom endpoint). */
  getFeatureInfoUrl?: string;
  /** MIME type for GetFeatureInfo responses, e.g. 'application/json' or 'text/xml'. */
  getFeatureInfoFormat?: string;
  /** Human-readable description of the layer (not rendered by the map, informational). */
  abstract?: string;
  /** Geographic extent [west, south, east, north] in WGS84. Fallback when source has no bounds; used for zoom-to-extent. */
  bounds?: [number, number, number, number];
  /** Total feature count reported by the source service (e.g. WFS), ahead of loading any features. May exceed the number actually loaded if capped. */
  featureCount?: number;
  /** Maximum number of features to show in the info panel for this layer. Excess features are truncated with a notice. */
  featureInfoLimit?: number;
  /** Attribute display configuration for the info tool. */
  attributes?: LayerAttributeConfig;
  /** Engines known to support this layer (skips runtime/style-fetch support checks). Default: auto-detected (may trigger a style fetch for style-backed layers). */
  supportedEngines?: Array<'maplibre' | 'openlayers' | 'leaflet' | 'cesium'>;
  /** Allow additional engine-specific or plugin fields. */
  [key: string]: unknown;
}

/** Controls which feature properties the info tool shows and how they are labelled. */
export interface LayerAttributeTranslation {
  /** Property name as it appears in the feature. */
  name: string;
  /** Human-readable label shown in the info panel. */
  translation: string;
  /** Optional unit string (include leading space if desired, e.g. ' m'). */
  unit?: string;
  /** Number of decimal places to display for numeric values. */
  decimals?: number;
  /** Multiply raw value by this factor before display. */
  multiplier?: number;
  /** Treat numeric value as a Unix timestamp and format as date. */
  date?: boolean;
  /** Map raw values to display labels. Optional operator ('==','<','<=','>','>=') matches range conditions in case expressions. */
  valuemap?: Array<{ value: unknown; label: string; operator?: string }>;
}

export interface LayerAttributeConfig {
  /** Ordered list of attribute display rules. Properties listed here appear first. */
  translations?: LayerAttributeTranslation[];
  /** Whitelist — only these property names are shown. When set, unlisted properties are hidden. */
  allowedAttributes?: string[];
  /** Blacklist — these property names are always hidden. */
  deniedAttributes?: string[];
}

/** WebMapX extensions shared by all layer types. */
interface WebMapXLayerBase {
  /** Unique identifier */
  id: string;
  /** Display label in the layer tree */
  title?: string;
  /**
   * Exclusive group key. When adding this layer, any active layer with the
   * same singleGroup is replaced at the same z-order slot.
   */
  singleGroup?: string;
  /** Fallback layer id when this layer cannot be activated (e.g. unsupported engine). */
  fallbackLayerId?: string;
  /** Layer-level zoom range (config override, e.g. for legend "zoom to level X" hints). */
  minzoom?: number;
  maxzoom?: number;
  /** Extended metadata (legendRole, styleUrl, spriteUrl, etc.) */
  metadata?: LayerMetadata;
}

/** Sub-layer spec within a CompositeStyleLayerConfig — maplibre-spec layer, plus minimal webmapx extensions. */
export interface SubLayerSpec {
  id?: string;
  type: string;
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
  filter?: unknown[];
  /** Webmapx extension: omit this sub-layer's row from the legend (e.g. an outline that shouldn't get its own entry). */
  hideFromLegend?: boolean;
}

/**
 * Standard maplibre-compatible render layer.
 * source references layerData.sources by id (global) or a source defined
 * inside a parent CompositeStyleLayerConfig (local).
 */
export interface StandardLayerConfig extends WebMapXLayerBase {
  type: 'raster' | 'fill' | 'line' | 'circle' | 'symbol' | 'background' | 'fill-extrusion' | 'heatmap' | 'hillshade';
  /** Source id — resolved local-first, then from layerData.sources. */
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
  filter?: unknown[];
}

/**
 * Composite style layer — wraps multiple sub-layers.
 *   url   : fetch a remote maplibre/mapbox style JSON; sources and layers
 *           are populated at runtime from the fetched document.
 *   sources/layers: inline sources (local) and sub-layer specs.
 *
 * Sub-layers reference sources by id: local sources (layer.sources) first,
 * then global layerData.sources.
 */
export interface CompositeStyleLayerConfig extends WebMapXLayerBase {
  type: 'style';
  /** MapLibre style spec version - must be 8 if present (omit for `url`-based remote styles). */
  version?: 8;
  /** Remote style URL (e.g. https://tiles.openfreemap.org/styles/liberty). */
  url?: string;
  /**
   * Inline sources keyed by logical name.
   * Values are raw source definitions (same shape as layerData.sources values).
   */
  sources?: Record<string, unknown>;
  /** Sub-layer specifications. */
  layers?: SubLayerSpec[];
  /**
   * Attribution for the remote style as a whole. Style layers may pull in many
   * sources (via `url`) whose individual attributions aren't enumerated locally,
   * so a layer-level override is allowed here (unlike other layer types, where
   * attribution comes from the source).
   */
  attribution?: string;
}

/** Allmaps warped historical map layer. */
export interface AllmapsLayerConfig extends WebMapXLayerBase {
  type: 'allmaps';
  /** Annotation URL (https://annotations.allmaps.org/...) */
  annotation: string;
}

export type AnyLayerConfig = StandardLayerConfig | CompositeStyleLayerConfig | AllmapsLayerConfig;

// ---------------------------------------------------------------------------
// Catalog / tree (UI only, optional)
// ---------------------------------------------------------------------------

export type TreeSelectionMode = 'multiple' | 'single';

export interface TreeNodeConfig {
  label?: string;
  layerId?: string;
  selectionMode?: TreeSelectionMode;
  selectionGroup?: string;
  allowNone?: boolean;
  stackOrder?: number;
  checked?: boolean;
  expanded?: boolean;
  children?: TreeNodeConfig[];
  /** When true, renders as a non-interactive section divider label inside a group. */
  separator?: boolean;
  /**
   * `getcapabilities` (or `capabilities`): the node lists the layers of a WMS GetCapabilities
   * document, loaded on first expand. `portolan`: the folders and layers of a Portolan catalog.
   */
  type?: 'getcapabilities' | 'capabilities' | 'portolan';
  /** WMS GetCapabilities URL, or the `catalog.json` of a Portolan library or of a folder in it. */
  url?: string;
  /** How a portolan node reads its catalog: all at once when it has an index (`auto`), always all, or per opened folder. */
  load?: 'auto' | 'all' | 'on-expand';
  /** WMS layer names, or names/paths of Portolan layers and folders, to offer, in this order; comma-separated string or array. */
  allowedLayers?: string | string[];
  /** Names (as in `allowedLayers`) to leave out; comma-separated string or array. */
  deniedLayers?: string | string[];
  /** Base URL(s) tiles are fetched from instead of the WMS itself; the GetMap query string is appended to each. */
  tilecacheUrl?: string | string[];
}

export interface CatalogConfig {
  label?: string;
  tree: TreeNodeConfig[];
  sources?: SourceConfig[];
  layers?: AnyLayerConfig[];
}

// ---------------------------------------------------------------------------
// Runtime layer data
// ---------------------------------------------------------------------------

export interface LayerDataConfig {
  /** Global source definitions. Loader injects id from the JSON object key. */
  sources?: SourceConfig[];
  /** Ordered layer definitions. Order matters for initial rendering. */
  layers?: AnyLayerConfig[];
  /** Shared attribute metadata catalog. Layer metadata.attributes can reference a key here as a string. */
  attributeMetadata?: Record<string, LayerAttributeConfig>;
}

// ---------------------------------------------------------------------------
// Application state & tools
// ---------------------------------------------------------------------------

export type ActiveLayerStateEntry = string | {
  ref?: string;
  layerId?: string;
  visible?: boolean;
  id?: string;
  [key: string]: unknown;
};

export interface AppStateConfig {
  activeBackground?: string;
  activeLayers?: ActiveLayerStateEntry[];
  activeExclusiveLayers?: Record<string, string>;
  /** Whether 3D terrain (elevation from the active hillshade layer) was enabled when saved. */
  terrainEnabled?: boolean;
}

export type ToolIconConfig = string | {
  /** Icon name inside the selected Shoelace icon library. */
  name?: string;
  /** Shoelace icon library name. Defaults to "default". */
  library?: string;
  /** Trusted SVG URL for one-off custom icons. */
  src?: string;
};

export interface ToolConfig {
  enabled: boolean;
  /** Human-facing tool label used for buttons, tooltips, and accessibility. */
  label?: string;
  /** Shoelace icon metadata used when a clickable control is generated. */
  icon?: ToolIconConfig;
  [key: string]: unknown;
}

export interface InsetMapBackgroundConfig {
  service: 'xyz';
  url?: string;
  tiles?: string[];
  attribution?: string;
  tileSize?: number;
}

export interface InsetMapToolConfig extends ToolConfig {
  zoomOffset?: number;
  baseScale?: number;
  styleUrl?: string;
  background?: InsetMapBackgroundConfig;
}

export interface MeasureToolConfig extends ToolConfig {
  closeThreshold?: number;
  finishThreshold?: number;
  colors?: {
    point?: string;
    line?: string;
    rubberBand?: string;
    polygon?: string;
  };
}

export interface SearchToolConfig extends ToolConfig {
  endpoint?: string;
  params?: Record<string, string | number | boolean>;
  maxResults?: number;
  defaultZoom?: number;
  marker?: boolean;
  persistOnSelect?: boolean;
  /** Search provider, used to enable provider-specific behavior. Currently only "nominatim" is recognized (case-insensitive). */
  provider?: string;
  /** Attribution added to the source of persisted (pinned) search results, when non-empty. */
  attribution?: string;
}

export interface InfoToolConfig extends ToolConfig {
  /** Google Maps API key. With one, a pinned result offers Street View; without, it does not. */
  googleApiKey?: string;
}

export interface StreetPhotosToolConfig extends ToolConfig {
  /**
   * Google Maps API key, usually `"{key-google}"`. With one, the panel offers
   * Google Street View beside Panoramax; without, the tool is Panoramax only.
   */
  googleApiKey?: string;
  /** Panoramax search API. Default: the federated catalogue, `https://api.panoramax.xyz/api`. */
  apiUrl?: string;
  /** Panoramax viewer that "Open in Panoramax" goes to. Default: `https://api.panoramax.xyz/`. */
  viewerUrl?: string;
  /** The least distance from the clicked spot a photo may be, in metres. Default: 50. */
  searchDistance?: number;
}

export interface ThreeDToolConfig extends ToolConfig {
  /** MapLibre terrain URL used by the 3D tool when no terrain layer exists in the configuration. */
  'maplibre-terrain-fallback-url'?: string;
  /** Cesium terrain URL used by the 3D tool when no terrain layer exists in the configuration. */
  'cesium-terrain-fallback-url'?: string;
}

export interface CoordinatesToolConfig extends ToolConfig {
  /**
   * Default display format for the cursor coordinate.
   * Values: 'geographic-en' | 'geographic-local' | 'lonlat' | 'latlon' | 'crs:<EPSG code>'
   * Example: "crs:28992" for Dutch RD New.
   */
  defaultFormat?: string;
}

/** `tools.compare` — the vertical compare slider. */
export interface CompareToolConfig extends ToolConfig {
  /** Names for the two halves, shown beside the handle. Defaults: "before" / "now". */
  labels?: { reference?: string; live?: string };
  /** Where the handle starts, as a percentage of the map width. Default 50. */
  initialSplit?: number;
}

/**
 * `tools.megaSlider` — a full-width, oversized opacity slider for kiosk/museum
 * displays. Always controls whichever layer is currently topmost in the
 * legend; there is nothing here to name that layer, since it is meant to keep
 * working if the layer on top ever changes.
 */
export interface MegaSliderToolConfig extends ToolConfig {
  /**
   * End labels shown beside the bar — positional (left/right), not "top/bottom":
   * `start` is the left label (the top layer, the one the slider controls) and
   * `end` is the right one. Default: the two layers' own catalog labels.
   */
  labels?: { start?: string; end?: string };
}

export interface ToolsConfig {
  coordinates?: CoordinatesToolConfig;
  compare?: CompareToolConfig;
  megaSlider?: MegaSliderToolConfig;
  layerTree?: ToolConfig;
  legend?: ToolConfig;
  measure?: MeasureToolConfig;
  insetMap?: InsetMapToolConfig;
  search?: SearchToolConfig;
  info?: InfoToolConfig;
  'street-photos'?: StreetPhotosToolConfig;
  [toolName: string]: ToolConfig | MeasureToolConfig | SearchToolConfig | InsetMapToolConfig | ThreeDToolConfig | InfoToolConfig | StreetPhotosToolConfig | CompareToolConfig | MegaSliderToolConfig | undefined;
}

/**
 * Internal camera + layer visibility/opacity shape applied for one story step — the same
 * shape as a permalink's decoded state (see `PermalinkState` in `src/utils/permalink.ts`),
 * reused here so applying a step never touches tool state (which permalinks never carry
 * either). Keys are kept short because `PermalinkState` is URL-encoded; config authors write
 * the human-readable `StoryStepConfigState` instead (see `toStoryStepState` in
 * `src/config/story-step-state.ts`) — this type is only for runtime/tool code.
 */
export interface StoryStepState {
  /** All layer ids relevant to this step (bottom-to-top order not significant here). */
  l: string[];
  /** Layer ids from `l` that should be hidden for this step. Omit or empty = all visible. */
  h?: string[];
  /** [lng, lat, zoom, bearing, pitch]. */
  v: [number, number, number, number, number];
  /** Per-layer transparency overrides (0-100%). */
  t?: Record<string, number>;
  /** Projection name (e.g. 'globe', or an OpenLayers view projection like 'EPSG:8857'). Omitted when mercator (default). */
  p?: string;
  /** Whether 3D terrain should be enabled for this step. */
  terrain?: boolean;
}

/** Camera position for a story step, written out as named fields instead of a positional tuple. */
export interface StoryStepView {
  center: [number, number];
  zoom: number;
  bearing?: number;
  pitch?: number;
}

/**
 * Human-readable camera + layer visibility/opacity to apply for one story step — this is what
 * config authors write in `state`. Converted straight to the short-key `StoryStepState` for
 * internal use via `toStoryStepState`.
 */
export interface StoryStepConfigState {
  /** All layer ids relevant to this step (bottom-to-top order not significant here). */
  layers: string[];
  /** Layer ids from `layers` that should be hidden for this step. Omit or empty = all visible. */
  hiddenLayers?: string[];
  view: StoryStepView;
  /** Per-layer transparency overrides (0-100%), keyed by layer id. */
  transparency?: Record<string, number>;
  /** Projection name (e.g. 'globe', or an OpenLayers view projection like 'EPSG:8857'). Omitted or 'mercator' = default. */
  projection?: string;
  /** Whether 3D terrain should be enabled for this step. */
  terrain?: boolean;
}

export interface StoryStepConfig {
  title?: string;
  /** Inline HTML content (sanitized on render). Mutually exclusive with `htmlUrl`. */
  html?: string;
  /**
   * URL to fetch HTML content from, resolved relative to the config file's own URL at load
   * time. Relative links/images inside the fetched HTML are resolved against this URL too.
   */
  htmlUrl?: string;
  state: StoryStepConfigState;
}

export interface StoryChapterConfig {
  id: string;
  title: string;
  buttonText?: string;
  steps: StoryStepConfig[];
}

export interface StoryConfig {
  name: string;
  description?: string;
  /** Overrides the tool panel's default width while this story is open (any CSS width value, e.g. "480px"). */
  width?: string;
  chapters: StoryChapterConfig[];
}

export interface StoriesConfig {
  stories: StoryConfig[];
}

export interface AppConfig {
  version?: number;
  /**
   * Absolute URL the config was loaded from, injected by the loader.
   *
   * Every path in a config is relative to the config file, and most are
   * resolved during normalisation. A tool that falls back to a *default* asset
   * path has nothing to resolve at that point — the default lives in the
   * component, not in the config — so it needs the base itself. Not written by
   * hand; a value in a config file is overwritten.
   */
  baseUrl?: string;
  /**
   * Where this config's API keys live, relative to the config file itself.
   *
   * Defaults to `./apikeys.json`, so a keys file beside the config serves every
   * config next to it; a config in a subdirectory reaches it with
   * `../apikeys.json`. An absolute URL is used as given.
   *
   * Keys are substituted into any `{key-<name>}` placeholder anywhere in the
   * config — a tile url, a WMS query, a tool option. The file is optional: with
   * no file the placeholders are left as they are.
   *
   * Config-relative rather than page-relative because a config is the thing
   * that knows which keys it needs, and one config is shown by several pages.
   */
  apiKeysFile?: string;
  project?: Record<string, unknown>;
  /**
   * Default appearance: `style` is form (atlas, folio, console, classroom,
   * glass, pebble, studio, island, ink), `theme` is light/dark (auto, light,
   * dark), `palette` the colours in both themes (default, ocean, forest,
   * coral, violet, graphite) and `font` replaces the style's face. A style or theme the viewer picks in the settings tool
   * outranks the config's; palette and font are the author's alone.
   */
  ui?: { style?: string; theme?: string; palette?: string; font?: string };
  map: MapConfig;
  runtimeMap?: RuntimeMapConfig;
  layerData: LayerDataConfig;
  catalog?: CatalogConfig;
  state?: AppStateConfig;
  tools?: ToolsConfig;
  stories?: StoriesConfig;
  /**
   * Plugin module URLs, relative to the config file (same origin) or on a
   * trusted CDN. Each is imported and its `register(api)` called before the
   * config is validated, so the tools it registers can be named in `tools`.
   */
  plugins?: string[];
}
