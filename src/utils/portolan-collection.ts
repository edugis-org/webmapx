/**
 * A Portolan collection read as a webmapx layer (docs/adr/0001-portolan-catalogs.md, step 1).
 *
 * Portolan (https://github.com/portolan-sdi/portolan-spec) is static STAC for cloud-native
 * geodata: one dataset per `collection.json`, its files as assets told apart by role —
 * `data` (GeoParquet or COG), `visual` (PMTiles), `style` (MapLibre GL v8, exactly one also
 * `default` when there are several), `thumbnail`. This module is pure: JSON in, plain objects
 * out, no fetching, so the rules can be tested on the spec's own reference catalog.
 *
 * What a layer is drawn from (`renderPath`) follows the spec's "use a `visual` asset if
 * present, otherwise render from source", with one guard of our own: rendering from source
 * means loading the whole GeoParquet into memory, which is only acceptable for a small file.
 * A large collection without a `visual` is not drawn at all rather than freezing the tab.
 *
 * A raster is drawn from its COG, coloured as the collection says (`pg:renders`, classes or the
 * `renders` of STAC's render extension, see `raster-colormap.ts`).
 */
import { collectionRenders, rampBetween, type NamedRasterRender } from './raster-colormap';
import { cogColormapUrl, cogMosaicUrl } from '../map/archive-urls';

/** Most rows a GeoParquet may have to be drawn from source (loaded whole as GeoJSON). */
export const MAX_SOURCE_ROWS = 50_000;
/** Most items of a collection that are offered as layers of their own; more of them is tiles, not maps. */
export const MAX_ITEM_LAYERS = 200;
/** When the row count is not declared, the file size decides instead. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

const STYLE_MEDIA_TYPES = ['application/vnd.mapbox.style+json', 'application/json'];
const PMTILES_MEDIA_TYPE = 'application/vnd.pmtiles';
const PARQUET_MEDIA_TYPE = 'application/vnd.apache.parquet';
const COG_MEDIA_TYPE = 'image/tiff';

/** URL wrappers webmapx reads as "this file, through a protocol" (same set as the config loader). */
const WRAPPER = /^(pmtiles|geoparquet|cog|portolan):\/\//;

export interface PortolanStyleRef {
  /** Asset key, e.g. `style-labeled`. */
  key: string;
  /** Human-readable name (the asset title, else the key). */
  title: string;
  /** Absolute URL of the style document. */
  href: string;
  isDefault: boolean;
}

export interface PortolanColumn {
  name: string;
  type?: string;
  description?: string;
}

export type PortolanRenderPath = 'tiles' | 'geoparquet' | 'raster' | 'mosaic' | 'none';

export interface PortolanCollectionInfo {
  url: string;
  id: string;
  title: string;
  description?: string;
  license?: string;
  /** One line for the map's attribution control. */
  attribution?: string;
  /** WGS84 [west, south, east, north]. */
  bbox?: [number, number, number, number];
  /** Style assets, the default first, then in document order. */
  styles: PortolanStyleRef[];
  /** The PMTiles derivative and the source-layer names it holds. */
  visual?: { href: string; layers: string[] };
  data?: { href: string; format: 'geoparquet' | 'parquet' | 'cog' | 'other'; size?: number };
  thumbnail?: string;
  columns: PortolanColumn[];
  rowCount?: number;
  /** A raster: its CRS when declared, the ways to colour it (the default first) and what it looks like otherwise. */
  raster?: { crs?: string; renders: NamedRasterRender[]; look: 'image' | 'hillshade' };
  /**
   * Images in map sheets: the list of items, the item asset holding the image, and one picture of
   * the whole for when the sheets are too small to open. With `renderPath` `geoparquet` the list
   * also has the outlines, and those are what is drawn when the sheets cannot be.
   */
  mosaic?: { list: string; asset: string; overview?: { href: string; crs: string } };
  renderPath: PortolanRenderPath;
  /** Nothing to draw itself, but its items are maps: each is a layer, `portolan://<item.json>`. */
  items?: { title: string; url: string }[];
  /** Why the collection cannot be drawn, when `renderPath` is `none`. */
  notDrawable?: string;
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/** True for a STAC Collection document (what a Portolan dataset is). */
export function isStacCollection(doc: unknown): doc is Json {
  return isRecord(doc) && doc.type === 'Collection' && isRecord(doc.assets);
}

/** True for a STAC Item document: one map of a collection that holds several. */
export function isStacItem(doc: unknown): doc is Json {
  return isRecord(doc) && doc.type === 'Feature' && isRecord(doc.assets);
}

/**
 * An item as a collection of its own, so that everything that reads a collection reads it too.
 * Who made it and under what licence is said by the collection it is in. Colours are not taken
 * from there: which of the items they are about is not said.
 */
export function itemAsCollection(item: Json, parent?: Json): Json {
  const properties = isRecord(item.properties) ? item.properties : {};
  const inherited = Object.fromEntries(['license', 'providers', 'attribution'].flatMap((key) => (parent?.[key] !== undefined ? [[key, parent[key]]] : [])));
  return {
    ...inherited,
    ...properties,
    ...(isRecord(item.renders) ? { renders: item.renders } : {}),
    type: 'Collection',
    id: item.id,
    title: str(properties.title) ?? item.id,
    ...(Array.isArray(item.bbox) ? { extent: { spatial: { bbox: [item.bbox] } } } : {}),
    assets: item.assets,
    links: item.links,
  };
}

/**
 * Resolves `href` against `base`, keeping a `pmtiles://`/`geoparquet://`/`cog://` wrapper around
 * the resolved file URL. `new URL` cannot do that itself: it reads the wrapper as the scheme and
 * leaves a relative path relative (`pmtiles://../x.pmtiles` stays as it is), or mangles an
 * absolute one (`pmtiles://https://a/x` becomes `pmtiles://https//a/x`).
 */
export function resolveWrappedUrl(href: string, base: string): string {
  const wrapper = WRAPPER.exec(href)?.[0];
  if (wrapper) return `${wrapper}${resolveWrappedUrl(href.slice(wrapper.length), base)}`;
  try {
    return new URL(href, base).toString().replace(/%7B([\w-]+)%7D/gi, '{$1}');
  } catch {
    return href;
  }
}

/** Only http(s) is ever fetched: hrefs come from catalog JSON, which is not ours. */
function fetchableUrl(href: unknown, base: string): string | undefined {
  const value = str(href);
  if (!value) return undefined;
  const resolved = resolveWrappedUrl(value, base);
  return /^https?:\/\//i.test(resolved) ? resolved : undefined;
}

function roles(asset: Json): string[] {
  return Array.isArray(asset.roles) ? asset.roles.filter((r): r is string => typeof r === 'string') : [];
}

function mediaType(asset: Json): string {
  return (str(asset.type) ?? '').split(';')[0].trim().toLowerCase();
}

function fullMediaType(asset: Json): string {
  return (str(asset.type) ?? '').toLowerCase();
}

/**
 * The collection's styles. The spec way is assets with role `style`; catalogs written before it
 * listed them in a `portolan:styles` manifest, which is read only for styles the asset scan did
 * not find (the rule portolan-browser applies, so half-migrated catalogs still render).
 */
export function collectionStyles(collection: Json, url: string): PortolanStyleRef[] {
  const assets = isRecord(collection.assets) ? collection.assets : {};
  const found: PortolanStyleRef[] = [];
  for (const [key, value] of Object.entries(assets)) {
    if (!isRecord(value) || !roles(value).includes('style')) continue;
    const type = mediaType(value);
    if (type && !STYLE_MEDIA_TYPES.includes(type)) continue;
    const href = fetchableUrl(value.href, url);
    if (!href) continue;
    found.push({ key, title: str(value.title) ?? key.replace(/^styles\//, ''), href, isDefault: roles(value).includes('default') });
  }

  const manifest = collection['portolan:styles'] ?? (isRecord(collection.properties) ? collection.properties['portolan:styles'] : undefined);
  if (Array.isArray(manifest)) {
    const seen = new Set(found.flatMap((s) => [s.key, s.href]));
    for (const entry of manifest) {
      const asset = typeof entry === 'string' && isRecord(assets[entry]) ? assets[entry] as Json : undefined;
      const href = asset ? fetchableUrl(asset.href, url) : isRecord(entry) ? fetchableUrl(entry.href, url) : undefined;
      const key = typeof entry === 'string' ? entry : isRecord(entry) ? str(entry.name) ?? href : undefined;
      if (!href || !key || seen.has(key) || seen.has(href) || seen.has(`styles/${key}`)) continue;
      seen.add(key).add(href);
      found.push({ key, title: str(asset?.title) ?? key, href, isDefault: false });
    }
  }

  // The default first. A collection with styles but no marker is either single-styled (the
  // spec: that one is the default) or in breach; either way the first one is the best guess.
  const index = found.findIndex((s) => s.isDefault);
  if (index > 0) found.unshift(...found.splice(index, 1));
  if (index < 0 && found.length > 0) found[0] = { ...found[0], isDefault: true };
  return found;
}

function collectionBbox(collection: Json): [number, number, number, number] | undefined {
  const extent = isRecord(collection.extent) ? collection.extent : undefined;
  const spatial = extent && isRecord(extent.spatial) ? extent.spatial : undefined;
  const first = Array.isArray(spatial?.bbox) ? spatial.bbox[0] : undefined;
  if (!Array.isArray(first) || !first.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  if (first.length === 4) return first as [number, number, number, number];
  if (first.length === 6) return [first[0], first[1], first[3], first[4]];
  return undefined;
}

function collectionAttribution(collection: Json): string | undefined {
  const own = str(collection.attribution);
  const providers = Array.isArray(collection.providers) ? collection.providers.filter(isRecord) : [];
  const makers = providers
    .filter((p) => roles(p).some((r) => r === 'producer' || r === 'licensor'))
    .map((p) => str(p.name))
    .filter((name): name is string => !!name);
  const who = own ?? (makers.length > 0 ? [...new Set(makers)].join(' / ') : undefined);
  const license = str(collection.license);
  const licenseText = license && license !== 'other' && license !== 'proprietary' ? license : undefined;
  if (!who) return licenseText;
  return licenseText ? `© ${who}, ${licenseText}` : `© ${who}`;
}

function hasGeometryColumn(collection: Json, columns: PortolanColumn[]): boolean {
  if (str(collection['table:primary_geometry'])) return true;
  return columns.some((c) => /^geometry\b/i.test(c.type ?? ''));
}

const isDataCog = (asset: Json): boolean =>
  roles(asset).includes('data') && mediaType(asset) === COG_MEDIA_TYPE && fullMediaType(asset).includes('geotiff');

/** Of several data files that are rasters: the one the first of the published colours is about. */
function colouredData(collection: Json, entries: [string, Json][]): [string, Json] | undefined {
  const cogs = entries.filter(([, a]) => isDataCog(a));
  const first = entries.find(([, a]) => roles(a).includes('data'));
  if (cogs.length < 2 || cogs[0] !== first || !isRecord(collection.renders)) return undefined;
  const named = Object.values(collection.renders).flatMap((r) => (isRecord(r) && Array.isArray(r.assets) ? [r.assets[0]] : []))[0];
  return cogs.find(([key]) => key === named);
}

/** The items a collection links to; none when there are so many that they must be tiles of something. */
function itemLinks(collection: Json, url: string): { title: string; url: string }[] {
  const links = Array.isArray(collection.links) ? collection.links.filter(isRecord).filter((l) => l.rel === 'item') : [];
  if (links.length > MAX_ITEM_LAYERS) return [];
  return links.flatMap((link) => {
    const href = fetchableUrl(link.href, url);
    if (!href) return [];
    const name = decodeURIComponent(new URL(href).pathname.split('/').pop() ?? '').replace(/\.json$/, '');
    return [{ title: str(link.title) ?? name, url: href }];
  });
}

/**
 * How a raster is drawn. PolderGIS names a look (`pg:look`) unless it is colours by value. One
 * band of more than 8 bits without either is drawn as grey between its published minimum and
 * maximum, or else as an elevation model, the rule of PolderGIS's own viewer.
 */
function rasterInfo(collection: Json, dataKey: string, data: Json, entries: [string, Json][], url: string): NonNullable<PortolanCollectionInfo['raster']> {
  const renders = collectionRenders(collection, dataKey, data);
  // A raster with more than one file may name colours for each.
  for (const [key, asset] of entries) {
    const href = key !== dataKey && isDataCog(asset) ? fetchableUrl(asset.href, url) : undefined;
    if (!href) continue;
    const code = str(asset['proj:code']) ?? str(collection['proj:code']);
    for (const render of collectionRenders(collection, key, asset)) {
      if (renders.some((r) => r.key === render.key)) continue;
      renders.push({ ...render, isDefault: false, file: { href, ...(code ? { crs: code } : {}) } });
    }
  }
  const crs = str(data['proj:code']) ?? str(collection['proj:code']);
  const named = str(collection['pg:look']);
  const base = { ...(crs ? { crs } : {}), renders };
  const chosen = isRecord(collection['pg:renders']) && Object.values(collection['pg:renders']).some((r) => isRecord(r) && r.default === true);
  if (named && named !== 'values' && !chosen) {
    return { ...base, renders: renders.map((r) => ({ ...r, isDefault: false })), look: named === 'image' ? 'image' : 'hillshade' };
  }
  if (renders.length) return { ...base, renders: renders.map((r, i) => ({ ...r, isDefault: i === 0 })), look: 'image' };
  const bands = Array.isArray(data.bands) ? data.bands.filter(isRecord) : [];
  const type = str(bands[0]?.data_type) ?? str(data.data_type);
  if (bands.length !== 1 || !type || /^u?int8$/.test(type)) return { ...base, look: 'image' };
  const statistics = isRecord(bands[0].statistics) ? bands[0].statistics : {};
  const grey = rampBetween('gray', statistics.minimum as number, statistics.maximum as number);
  return grey
    ? { ...base, renders: [{ key: 'values', title: 'Values', isDefault: true, render: { ...grey, stored: true } }], look: 'image' }
    : { ...base, look: 'hillshade' };
}

/** The collection's map sheets: PolderGIS's kind `mosaic`, or items with an asset that is an RGB image. */
function mosaicInfo(collection: Json, entries: [string, Json][], url: string): PortolanCollectionInfo['mosaic'] {
  const list = entries.find(([, a]) => roles(a).includes('collection-mirror') && mediaType(a) === PARQUET_MEDIA_TYPE);
  const href = list && fetchableUrl(list[1].href, url);
  if (!href) return undefined;
  const isImage = (asset: unknown): asset is Json => {
    if (!isRecord(asset) || mediaType(asset) !== COG_MEDIA_TYPE || !roles(asset).includes('data')) return false;
    const names = (Array.isArray(asset.bands) ? asset.bands.filter(isRecord) : []).map((b) => b['eo:common_name'] ?? b.name);
    // In this order: the first three bands are what is shown.
    return names.slice(0, 3).join() === 'red,green,blue';
  };
  const described = Object.entries(isRecord(collection.item_assets) ? collection.item_assets : {}).filter(([, a]) => isImage(a));
  const asset = (described.find(([, a]) => roles(a as Json).includes('visual')) ?? described[0])?.[0]
    ?? (collection['pg:kind'] === 'mosaic' ? 'data' : undefined);
  if (!asset) return undefined;
  const overview = entries.find(([, a]) => roles(a).includes('overview') && mediaType(a) === COG_MEDIA_TYPE)?.[1];
  const overviewHref = overview && fetchableUrl(overview.href, url);
  const crs = str(overview?.['proj:code']);
  return { list: href, asset, ...(overviewHref && crs ? { overview: { href: overviewHref, crs } } : {}) };
}

/** Reads what a viewer needs from a collection document fetched from `url`. */
export function readPortolanCollection(collection: Json, url: string): PortolanCollectionInfo {
  const assets = isRecord(collection.assets) ? collection.assets : {};
  const entries = Object.entries(assets).filter((e): e is [string, Json] => isRecord(e[1]));
  const withRole = (role: string) => entries.find(([, a]) => roles(a).includes(role));

  const columns: PortolanColumn[] = Array.isArray(collection['table:columns'])
    ? collection['table:columns'].filter(isRecord).flatMap((c) => {
      const name = str(c.name);
      return name ? [{ name, type: str(c.type), description: str(c.description) }] : [];
    })
    : [];
  // The table extension's field, on the collection or its data asset; PolderGIS libraries
  // published before 2026-12-17 only have their own name for it.
  const counted = withRole('data')?.[1];
  const rowCount = [collection['table:row_count'], counted?.['table:row_count'], counted?.['pg:featureCount']]
    .find((n): n is number => typeof n === 'number');

  // `visual`: the PMTiles derivative. Its layer names come from the `rel: pmtiles` link.
  let visual: PortolanCollectionInfo['visual'];
  const visualAsset = entries.find(([, a]) => roles(a).includes('visual') && mediaType(a) === PMTILES_MEDIA_TYPE);
  const visualHref = visualAsset ? fetchableUrl(visualAsset[1].href, url) : undefined;
  if (visualHref) {
    const links = Array.isArray(collection.links) ? collection.links.filter(isRecord) : [];
    const pmtilesLink = links.find((l) => l.rel === 'pmtiles' && fetchableUrl(l.href, url) === visualHref)
      ?? links.find((l) => l.rel === 'pmtiles');
    const layers = Array.isArray(pmtilesLink?.['pmtiles:layers'])
      ? (pmtilesLink['pmtiles:layers'] as unknown[]).filter((n): n is string => typeof n === 'string')
      : [];
    visual = { href: visualHref, layers };
  }

  let data: PortolanCollectionInfo['data'];
  const dataAsset = colouredData(collection, entries) ?? withRole('data');
  const dataHref = dataAsset ? fetchableUrl(dataAsset[1].href, url) : undefined;
  if (dataAsset && dataHref) {
    const type = mediaType(dataAsset[1]);
    const format = type === PARQUET_MEDIA_TYPE
      ? (hasGeometryColumn(collection, columns) ? 'geoparquet' : 'parquet')
      : type === COG_MEDIA_TYPE && fullMediaType(dataAsset[1]).includes('geotiff') ? 'cog' : 'other';
    const size = typeof dataAsset[1]['file:size'] === 'number' ? dataAsset[1]['file:size'] as number : undefined;
    data = { href: dataHref, format, ...(size !== undefined ? { size } : {}) };
  }

  const mosaic = visual ? undefined : mosaicInfo(collection, entries, url);
  let renderPath: PortolanRenderPath = 'none';
  let notDrawable: string | undefined;
  if (visual) {
    renderPath = 'tiles';
  } else if (data?.format === 'geoparquet') {
    const small = rowCount !== undefined ? rowCount <= MAX_SOURCE_ROWS : (data.size ?? Infinity) <= MAX_SOURCE_BYTES;
    if (small) renderPath = 'geoparquet';
    else notDrawable = `too large to draw without map tiles (${rowCount !== undefined ? `${rowCount} rows` : 'size unknown'}); the collection has no PMTiles "visual" asset`;
  } else if (data?.format === 'cog') {
    renderPath = 'raster';
  } else if (mosaic) {
    renderPath = 'mosaic';
  } else {
    notDrawable = data?.format === 'parquet' ? 'a table without geometry'
      : dataAsset && /zarr/.test(`${mediaType(dataAsset[1])} ${data?.href ?? ''}`) ? 'Zarr is not supported'
      : 'no drawable asset';
  }
  const items = renderPath === 'none' ? itemLinks(collection, url) : [];

  const thumbnailAsset = withRole('thumbnail');
  const thumbnail = thumbnailAsset ? fetchableUrl(thumbnailAsset[1].href, url) : undefined;
  const id = str(collection.id) ?? url;

  return {
    url,
    id,
    title: str(collection.title) ?? id,
    ...(str(collection.description) ? { description: str(collection.description) } : {}),
    ...(str(collection.license) ? { license: str(collection.license) } : {}),
    ...(collectionAttribution(collection) ? { attribution: collectionAttribution(collection) } : {}),
    ...(collectionBbox(collection) ? { bbox: collectionBbox(collection) } : {}),
    styles: collectionStyles(collection, url),
    ...(visual ? { visual } : {}),
    ...(data ? { data } : {}),
    ...(thumbnail ? { thumbnail } : {}),
    columns,
    ...(rowCount !== undefined ? { rowCount } : {}),
    ...(mosaic ? { mosaic } : {}),
    ...(renderPath === 'raster' && dataAsset ? { raster: rasterInfo(collection, dataAsset[0], dataAsset[1], entries, url) } : {}),
    renderPath,
    ...(items.length ? { items } : {}),
    ...(notDrawable ? { notDrawable } : {}),
  };
}

/** The colours a raster is drawn with: the named ones, else the default; undefined when it is drawn in another look. */
export function chosenRender(info: PortolanCollectionInfo, key?: string): NamedRasterRender | undefined {
  const renders = info.raster?.renders ?? [];
  return renders.find((r) => r.key === key) ?? renders.find((r) => r.isDefault);
}

/** The source a raster collection is drawn from: its COG, coloured, or as an elevation model. */
export function rasterSource(info: PortolanCollectionInfo, key?: string): Json | null {
  if (info.renderPath !== 'raster' || !info.raster || !info.data) return null;
  const render = chosenRender(info, key);
  const shaded = !render && info.raster.look === 'hillshade';
  const { href, crs } = render?.file ?? { href: info.data.href, crs: info.raster.crs };
  return {
    type: shaded ? 'raster-dem' : 'raster',
    url: render ? cogColormapUrl(href, render.render) : `cog://${href}${shaded ? '#dem' : ''}`,
    ...(shaded ? { encoding: 'mapbox' } : {}),
    ...(crs ? { crs } : {}),
    ...(info.attribution ? { attribution: info.attribution } : {}),
  };
}

/** A raster collection as a style of one layer. Classes are not blended into each other. */
export function rasterStyle(info: PortolanCollectionInfo, key?: string): Json | null {
  const source = rasterSource(info, key);
  if (!source) return null;
  const render = chosenRender(info, key);
  const classed = render && render.render.type !== 'interpolate';
  return {
    version: 8,
    sources: { data: source },
    layers: [{
      id: 'data',
      type: source.type === 'raster-dem' ? 'hillshade' : 'raster',
      source: 'data',
      ...(classed ? { paint: { 'raster-resampling': 'nearest' } } : {}),
    }],
  };
}

/** The source map sheets are drawn from. */
export function mosaicSource(info: PortolanCollectionInfo): Json | null {
  if (!info.mosaic) return null;
  return { type: 'raster', url: cogMosaicUrl(info.mosaic.list, info.mosaic.asset), ...(info.attribution ? { attribution: info.attribution } : {}) };
}

/**
 * Map sheets as a style: from `switchZoom` the images, over the overview when there is one; below
 * it the overview, or else the outlines of the sheets.
 */
export function mosaicStyle(info: PortolanCollectionInfo, switchZoom: number): Json | null {
  const sheets = mosaicSource(info);
  if (!sheets || !info.mosaic) return null;
  const attribution = info.attribution ? { attribution: info.attribution } : {};
  const outlines = info.mosaic.overview ? null : collectionSource(info);
  const sources: Json = { sheets };
  const layers: Json[] = [];
  if (info.mosaic.overview) {
    sources.overview = { type: 'raster', url: `cog://${info.mosaic.overview.href}`, crs: info.mosaic.overview.crs, ...attribution };
    layers.push({ id: 'overview', type: 'raster', source: 'overview' });
  } else if (outlines) {
    sources.outlines = outlines;
    layers.push({
      id: 'outlines', type: 'fill', source: 'outlines', maxzoom: switchZoom,
      metadata: { label: 'Map sheets (zoom in to see the images)' },
      paint: { 'fill-color': '#444444', 'fill-opacity': 0.15, 'fill-outline-color': '#444444' },
    });
  }
  layers.push({ id: 'sheets', type: 'raster', source: 'sheets', minzoom: switchZoom });
  return { version: 8, sources, layers };
}

/** Strips any wrapper and query, for comparing two references to one file. */
function fileKey(url: string): string {
  return url.replace(WRAPPER, '').split(/[?#]/)[0];
}

/** The source the collection's data is drawn from, in webmapx/MapLibre source form. */
function collectionSource(info: PortolanCollectionInfo): Json | null {
  // Attribution rides on the source: that is where every engine's attribution control reads it.
  const attribution = info.attribution ? { attribution: info.attribution } : {};
  if (info.renderPath === 'tiles' && info.visual) return { type: 'vector', url: `pmtiles://${info.visual.href}`, ...attribution };
  if (info.renderPath === 'geoparquet' && info.data) return { type: 'geojson', data: `geoparquet://${info.data.href}`, ...attribution };
  return null;
}

/**
 * Binds a style document to the collection's own data. A Portolan style names its source
 * relative to the style file (`pmtiles://../x.pmtiles`), and a style for a render-from-source
 * collection points a `vector` source at the `.parquet` file — not something MapLibre can
 * read. Every source that refers to one of the collection's files (or to nothing) is
 * therefore replaced by the collection's drawable source; other sources (a basemap the style
 * leans on) are kept, resolved against the style URL.
 */
export function bindStyleToCollection(style: Json, styleUrl: string, info: PortolanCollectionInfo): Json | null {
  const own = collectionSource(info);
  if (!own) return null;
  const ownFiles = new Set([info.visual?.href, info.data?.href].filter((h): h is string => !!h).map(fileKey));
  const sources = isRecord(style.sources) ? style.sources : {};
  const bound: Json = {};
  for (const [id, value] of Object.entries(sources)) {
    if (!isRecord(value)) continue;
    const ref = str(value.url) ?? str(value.data) ?? (Array.isArray(value.tiles) ? str(value.tiles[0]) : undefined);
    const resolved = ref ? resolveWrappedUrl(ref, styleUrl) : undefined;
    if (!resolved || ownFiles.has(fileKey(resolved))) {
      bound[id] = { ...own };
      continue;
    }
    const copy: Json = { ...value };
    if (str(value.url)) copy.url = resolveWrappedUrl(value.url as string, styleUrl);
    if (str(value.data)) copy.data = resolveWrappedUrl(value.data as string, styleUrl);
    if (Array.isArray(value.tiles)) copy.tiles = value.tiles.map((t) => (typeof t === 'string' ? resolveWrappedUrl(t, styleUrl) : t));
    bound[id] = copy;
  }
  const layers = Array.isArray(style.layers) ? style.layers.filter(isRecord) : [];
  // A layer drawing from the collection's GeoJSON must not keep a `source-layer`: a GeoJSON
  // source has none, and MapLibre then draws nothing.
  const geojsonSources = new Set(Object.entries(bound).filter(([, s]) => isRecord(s) && s.type === 'geojson').map(([id]) => id));
  const boundLayers = layers.map((layer) => {
    if (typeof layer.source === 'string' && geojsonSources.has(layer.source) && 'source-layer' in layer) {
      const { 'source-layer': _dropped, ...rest } = layer;
      return rest;
    }
    return layer;
  });
  return {
    ...style,
    sources: bound,
    layers: boundLayers,
    ...(str(style.glyphs) ? { glyphs: resolveWrappedUrl(style.glyphs as string, styleUrl) } : {}),
    ...(str(style.sprite) ? { sprite: resolveWrappedUrl(style.sprite as string, styleUrl) } : {}),
  };
}

/**
 * A style for a collection that ships none (the spec requires one, but a reader should not
 * show nothing for a collection that breaks that rule). One fill, line and circle layer per
 * source layer, each filtered on geometry type and without paint, so webmapx's unstyled look
 * (`default-paint.ts`) applies.
 */
export function fallbackStyle(info: PortolanCollectionInfo): Json | null {
  const own = collectionSource(info);
  if (!own) return null;
  const sourceLayers: (string | undefined)[] = own.type === 'vector'
    ? (info.visual?.layers.length ? info.visual.layers : [info.id.split('/').pop()])
    : [undefined];
  const kinds: [string, string[]][] = [
    ['fill', ['Polygon', 'MultiPolygon']],
    ['line', ['LineString', 'MultiLineString']],
    ['circle', ['Point', 'MultiPoint']],
  ];
  const layers = sourceLayers.flatMap((sourceLayer) => kinds.map(([type, geometries]) => ({
    id: `${sourceLayer ?? 'data'}-${type}`,
    type,
    source: 'data',
    ...(sourceLayer ? { 'source-layer': sourceLayer } : {}),
    filter: ['in', ['geometry-type'], ['literal', geometries]],
  })));
  return { version: 8, sources: { data: own }, layers };
}

/** Layer metadata webmapx keeps for a Portolan layer: what later steps (style picker, table) need. */
export function portolanLayerMetadata(info: PortolanCollectionInfo, style?: { key: string }): Json {
  return {
    ...(info.description ? { abstract: info.description } : {}),
    ...(info.bbox ? { bounds: info.bbox } : {}),
    ...(info.rowCount !== undefined ? { featureCount: info.rowCount } : {}),
    portolan: {
      collectionUrl: info.url,
      ...(style ? { style: style.key } : {}),
      styles: (info.raster?.renders ?? info.styles).map(({ key, title, isDefault }) => ({ key, title, isDefault })),
      ...(info.data ? { data: info.data.href, dataFormat: info.data.format } : {}),
      ...(info.visual ? { visual: info.visual.href } : {}),
      ...(info.thumbnail ? { thumbnail: info.thumbnail } : {}),
      ...(info.license ? { license: info.license } : {}),
      columns: info.columns,
    },
  };
}

/**
 * A collection's style as layers of the config's own ("own style" in setup): the same
 * paint, filters and source-layers as the publisher's, but drawing from `sourceId`, a
 * config source that names the collection (`portolan://<collection.json>`), so the author
 * can restyle it and the data still follows the collection when it is republished.
 *
 * Only layers that draw the collection's own data are kept. A layer with no source (a
 * background) or one drawing another source (a basemap the style leans on) is counted in
 * `dropped` rather than copied: it is not part of this dataset, and copying it would add
 * a second basemap to the author's map. With no style (`style` null) the collection's
 * fallback layers are used, as the map itself does.
 */
export function ownStyleLayers(
  info: PortolanCollectionInfo,
  sourceId: string,
  style: { doc: Json; url: string } | null,
): { layers: Json[]; dropped: number } | null {
  const own = collectionSource(info);
  if (!own) return null;
  const bound = style ? bindStyleToCollection(style.doc, style.url, info) : fallbackStyle(info);
  if (!bound) return null;
  const sources = isRecord(bound.sources) ? bound.sources : {};
  const ownIds = new Set(Object.entries(sources)
    .filter(([, s]) => isRecord(s) && s.type === own.type && s.url === own.url && s.data === own.data)
    .map(([id]) => id));
  const all = Array.isArray(bound.layers) ? bound.layers.filter(isRecord) : [];
  const layers = all
    .filter((layer) => typeof layer.source === 'string' && ownIds.has(layer.source))
    .map((layer) => ({ ...layer, source: sourceId }));
  return { layers, dropped: all.length - layers.length };
}
