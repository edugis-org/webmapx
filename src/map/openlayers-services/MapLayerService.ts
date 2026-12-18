// src/map/openlayers-services/MapLayerService.ts

import { ILayerService, LayerInsertOptions, type QueryLayerFeaturesOptions } from '../IMapInterfaces';
import { normalizeRawSource } from '../layer-source-utils';
import { archiveFileUrl, archiveProtocolOf } from '../archive-urls';
import { isReprojectUrl } from '../reproject/reproject-url';
import { normalizeCompositeLayer, findNormalizedSource, type NormalizedCompositeSpec } from '../composite-layer-utils';
import type { AnyLayerConfig, StandardLayerConfig, CompositeStyleLayerConfig, SourceConfig, WMSSourceConfig, SubLayerSpec } from '../../config/types';
import { MapStateStore } from '../../store/map-state-store';
import OLMap from 'ol/Map';
import { featureProjectionOf } from './projection-support';
import { transformExtent, get as getProjection } from 'ol/proj';
import { unByKey } from 'ol/Observable';
import type { EventsKey } from 'ol/events';
import { mayMatchFilter, isSelectiveFilter } from './filter-prefilter';
import { matchesFilter } from '../../utils/maplibre-expression-evaluator';
import { intersects } from 'ol/extent';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import VectorTileLayer from 'ol/layer/VectorTile';
import XYZ from 'ol/source/XYZ';
import VectorSource from 'ol/source/Vector';
import VectorTileSource from 'ol/source/VectorTile';
import { WebmapxGeoJSON as GeoJSON } from './geojson-format';
import MVT from 'ol/format/MVT';
import RenderFeature, { toFeature } from 'ol/render/Feature';
import ImageWMS from 'ol/source/ImageWMS';
import ImageLayer from 'ol/layer/Image';
import TileWMS from 'ol/source/TileWMS';
import { createXYZ } from 'ol/tilegrid';
import { createFromTemplate } from 'ol/tileurlfunction';
import type { TileCoord } from 'ol/tilecoord';
import type Projection from 'ol/proj/Projection';
import type BaseLayer from 'ol/layer/Base';
import type { WarpedMapLayer } from '@allmaps/openlayers';
import { stylefunction } from 'ol-mapbox-style';
import { evaluateNumber } from '../../utils/maplibre-expression-evaluator';
import { assembleTileFeatures, type TileFeatureRecord } from '../vector-tile-features';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import Style from 'ol/style/Style';
import Fill from 'ol/style/Fill';

const WARPEDMAP_PROTOCOL = 'warpedmap://';

/**
 * A box big enough to hold any projected world, used only to ask a vector-tile
 * layer for everything it currently holds. See queryLayerFeatures.
 */
const WORLD_EXTENT: [number, number, number, number] = [-2e7, -2e7, 2e7, 2e7];

/**
 * A url with some parameters set or removed, tile placeholders intact.
 *
 * Used only for a source that has no `params` of its own; a value may contain a
 * `#` (a colour in an SLD document), which would otherwise truncate the query.
 */
function withQueryParams(raw: string, params: Record<string, string | null>): string {
    const query = raw.indexOf('?');
    const safe = query === -1 ? raw : raw.slice(0, query + 1) + raw.slice(query + 1).replace(/#/g, '%23');
    let url: URL;
    try {
        url = new URL(safe, window.location.href);
    } catch (_) {
        return raw;
    }
    for (const [name, value] of Object.entries(params)) {
        for (const key of [...url.searchParams.keys()]) {
            if (key.toLowerCase() === name.toLowerCase()) url.searchParams.delete(key);
        }
        if (value !== null) url.searchParams.set(name, value);
    }
    return url.href.replace(/%7B/g, '{').replace(/%7D/g, '}');
}

export class MapLayerService implements ILayerService {
    private map: OLMap;
    private store: MapStateStore;
    private logicalToNative: Map<string, string[]> = new Map();
    private logicalSourceToNative: Map<string, string> = new Map();
    private nativeLayerToSource: Map<string, string> = new Map();
    private nativeLayerInstances: Map<string, BaseLayer> = new Map();
    /** Authored `raster-opacity` paint value (number or zoom expression) per native raster/image layer. */
    private rasterOpacityAuthored: Map<string, unknown> = new Map();
    /** Current transparency-slider factor per native raster/image layer (default 1 = untouched). */
    private rasterOpacityFactor: Map<string, number> = new Map();
    private spriteResourceCache: Map<string, Promise<{ spriteData: Record<string, unknown>; spriteImageUrl: string } | null>> = new Map();
    // Track WarpedMapLayer instances for cleanup
    private warpedMapLayers: Map<string, WarpedMapLayer> = new Map();
    private compositeSubLayerCache: Map<string, { spec: SubLayerSpec; sourceConfig: SourceConfig }> = new Map();
    /**
     * One `VectorSource` per GeoJSON source, keyed by native source id, shared
     * by every native layer that draws it. A layer split into sublayers used to
     * get one copy of the data per sublayer — each fetching and parsing the
     * file again — so a 10 MB layer split into 51 classes took half a gigabyte
     * and crashed the tab.
     */
    private readonly geojsonSources = new Map<string, VectorSource>();
    /**
     * Narrowed views of a shared GeoJSON source — one per selective filter,
     * holding only the features that filter can pass — keyed by native source id
     * and then by filter. A layer draws its view, while queries, data reads and
     * writes go to the shared source, which the views follow.
     */
    private readonly geojsonViews = new Map<string, Map<string, { source: VectorSource; keys: EventsKey[] }>>();
    /** Style-backed vector tile layers (whole GL style rendered via `stylefunction`), keyed by nativeLayerId. */
    private styleBackedLayerCache: Map<string, {
        layer: VectorTileLayer;
        layerConfig: CompositeStyleLayerConfig;
        sourceConfig: SourceConfig & { type: 'vector' };
        mapboxLayerIds: string | string[];
        spriteResources: { spriteData: Record<string, unknown>; spriteImageUrl: string } | null;
    }> = new Map();
    private sourceIdCounter = 0;

    /** Layout (vs. paint) properties for GL style layers — mirrors maplibre's MapLayerService.LAYOUT_KEYS. */
    private static readonly LAYOUT_KEYS = new Set(['text-size', 'icon-size', 'text-field', 'visibility']);

    constructor(map: OLMap, store: MapStateStore) {
        this.map = map;
        this.store = store;
    }

    private findLayerIndexByInstance(target: BaseLayer): number {
        const layers = this.map.getLayers().getArray();
        return layers.findIndex((entry) => entry === target);
    }

    private resolveInsertIndexFromOptions(options?: LayerInsertOptions): number | undefined {
        if (options?.beforeLayerId) {
            const beforeNativeLayerIds = this.logicalToNative.get(options.beforeLayerId) ?? [];
            for (const nativeLayerId of beforeNativeLayerIds) {
                const instance = this.nativeLayerInstances.get(nativeLayerId);
                if (!instance) continue;
                const index = this.findLayerIndexByInstance(instance);
                if (index >= 0) return index;
            }
            // Fallback: inline layer — OL layer has __mapLayerId set by CoreService
            const mapLayers = this.map.getLayers().getArray();
            const idx = mapLayers.findIndex((l: any) => l.__mapLayerId === options.beforeLayerId);
            if (idx >= 0) return idx;
        }

        if (options?.afterLayerId) {
            const afterNativeLayerIds = this.logicalToNative.get(options.afterLayerId) ?? [];
            for (let idx = afterNativeLayerIds.length - 1; idx >= 0; idx -= 1) {
                const instance = this.nativeLayerInstances.get(afterNativeLayerIds[idx]);
                if (!instance) continue;
                const index = this.findLayerIndexByInstance(instance);
                if (index >= 0) return index + 1;
            }
            // Fallback: inline layer
            const mapLayers = this.map.getLayers().getArray();
            const idx = mapLayers.findIndex((l: any) => l.__mapLayerId === options.afterLayerId);
            if (idx >= 0) return idx + 1;
        }

        return undefined;
    }

    private resolveInsertIndex(options?: LayerInsertOptions): number | undefined {
        const explicit = this.resolveInsertIndexFromOptions(options);
        if (explicit !== undefined) return explicit;

        // Fallback: findLayerIndexByInstance may miss OL-version-incompatible layers (e.g. WarpedMapLayer).
        // Derive index from logicalToNative insertion order (generic layer controls this order).
        const anchorId = options?.beforeLayerId ?? options?.afterLayerId;
        if (!anchorId) return undefined;
        const isBefore = options?.beforeLayerId !== undefined;
        let count = 0;
        for (const [logicalId, nativeIds] of this.logicalToNative.entries()) {
            if (logicalId === anchorId) return isBefore ? count : count + nativeIds.length;
            for (const id of nativeIds) {
                if (this.nativeLayerInstances.has(id)) count++;
            }
        }
        return undefined;
    }

    private addMapLayerAtIndex(layer: BaseLayer, insertIndex?: number): number | undefined {
        if (typeof insertIndex !== 'number' || !Number.isFinite(insertIndex)) {
            this.map.addLayer(layer);
            return undefined;
        }

        const layers = this.map.getLayers();
        const clamped = Math.max(0, Math.min(insertIndex, layers.getLength()));
        layers.insertAt(clamped, layer);
        return clamped + 1;
    }

    /**
     * Repoints the layers drawing one logical source at different urls.
     *
     * OpenLayers builds a source per layer rather than sharing one by id, and it
     * has two shapes for the same WMS: `XYZ` when the GetMap query is already
     * baked into the url, `TileWMS`/`ImageWMS` when the request is assembled
     * from `params`. The first takes the url as given; the second must be told
     * in its own terms, so the new url's query is folded into its params —
     * otherwise the layer would keep asking for the old style.
     */
    /**
     * Every spelling of one source's id.
     *
     * `nativeLayerToSource` is keyed by the *native* source id this service
     * invented (`src-<logical id>-<n>`), while every caller outside the engine
     * — the style panel, the store — knows the logical one from the config. A
     * straight comparison therefore matched nothing, and both `getSourceTiles`
     * and `setSourceTiles` answered "this engine cannot repoint a live source"
     * for sources it repoints perfectly well.
     */
    private sourceIdAliases(sourceId: string): Set<string> {
        const aliases = new Set<string>([sourceId]);
        const native = this.logicalSourceToNative.get(sourceId);
        if (native) aliases.add(native);
        for (const [logical, nativeId] of this.logicalSourceToNative.entries()) {
            if (nativeId === sourceId) aliases.add(logical);
        }
        return aliases;
    }

    setSourceTiles(sourceId: string, tiles: string[]): boolean {
        const [url] = tiles;
        if (!url) return false;
        let changed = false;
        const wanted = this.sourceIdAliases(sourceId);
        for (const [nativeLayerId, layerSourceId] of this.nativeLayerToSource.entries()) {
            if (!wanted.has(layerSourceId)) continue;
            const layer = this.nativeLayerInstances.get(nativeLayerId) as
                { getSource?: () => unknown } | undefined;
            const source = layer?.getSource?.() as {
                setUrl?: (url: string) => void;
                updateParams?: (params: Record<string, string>) => void;
                getParams?: () => Record<string, unknown>;
            } | undefined;
            if (!source) continue;
            if (typeof source.updateParams === 'function') {
                const { params } = this.parseUrlParams(url);
                // Uppercased, because a WMS source's params are matched by the
                // exact key it was built with.
                const upper: Record<string, string> = {};
                for (const [key, value] of Object.entries(params)) upper[key.toUpperCase()] = value;
                // `updateParams` merges, so a parameter the new url *drops* —
                // `SLD_BODY` when a style is handed back to the service — would
                // survive forever and the layer would never go back to normal.
                // The live params object is the source's own, so a key removed
                // here is removed from the request.
                const live = source.getParams?.();
                if (live) {
                    for (const key of Object.keys(live)) {
                        if (!(key.toUpperCase() in upper)) delete live[key];
                    }
                }
                source.updateParams(upper);
                changed = true;
            } else if (typeof source.setUrl === 'function') {
                source.setUrl(url);
                changed = true;
            }
        }
        return changed;
    }

    /**
     * Changes request parameters on a live source — what OpenLayers is actually
     * built for.
     *
     * A `TileWMS`/`ImageWMS` holds its query as `params` and assembles
     * `SERVICE`, `REQUEST`, `WIDTH`, `HEIGHT` and the bounding box itself as it
     * fetches. `updateParams` is therefore the *native* expression of "ask the
     * same service for a differently drawn picture", where going through a url
     * means fabricating one here and taking it apart again in `setSourceTiles`
     * — a round trip that drops what the engine adds itself. A source with no
     * params (an `XYZ` built from a baked GetMap url) is rewritten instead.
     */
    setSourceParams(sourceId: string, params: Record<string, string | null>): boolean {
        const wanted = this.sourceIdAliases(sourceId);
        let changed = false;
        for (const [nativeLayerId, layerSourceId] of this.nativeLayerToSource.entries()) {
            if (!wanted.has(layerSourceId)) continue;
            const layer = this.nativeLayerInstances.get(nativeLayerId) as
                { getSource?: () => unknown } | undefined;
            const source = layer?.getSource?.() as {
                updateParams?: (params: Record<string, string>) => void;
                getParams?: () => Record<string, unknown>;
                getUrls?: () => string[];
                getUrl?: () => string | undefined;
                setUrl?: (url: string) => void;
            } | undefined;
            if (!source) continue;
            if (typeof source.updateParams === 'function') {
                const live = source.getParams?.();
                const next: Record<string, string> = {};
                for (const [name, value] of Object.entries(params)) {
                    // A parameter is removed from the source's own object:
                    // `updateParams` merges, so it cannot take one away.
                    if (live) {
                        for (const key of Object.keys(live)) {
                            if (key.toLowerCase() === name.toLowerCase()) delete live[key];
                        }
                    }
                    if (value !== null) next[name.toUpperCase()] = value;
                }
                source.updateParams(next);
                changed = true;
                continue;
            }
            const base = source.getUrls?.()?.[0] ?? source.getUrl?.();
            if (typeof base !== 'string' || typeof source.setUrl !== 'function') continue;
            source.setUrl(withQueryParams(base, params));
            changed = true;
        }
        return changed;
    }

    /**
     * The request url the live source uses. A `TileWMS`/`ImageWMS` keeps its
     * query in `params` rather than in the url, so it is put back together here
     * — that assembled url is what a caller rewrites and hands to setSourceTiles.
     */
    getSourceTiles(sourceId: string): string[] | null {
        const wanted = this.sourceIdAliases(sourceId);
        for (const [nativeLayerId, layerSourceId] of this.nativeLayerToSource.entries()) {
            if (!wanted.has(layerSourceId)) continue;
            const layer = this.nativeLayerInstances.get(nativeLayerId) as { getSource?: () => unknown } | undefined;
            const source = layer?.getSource?.() as {
                getUrls?: () => string[];
                getUrl?: () => string | undefined;
                getParams?: () => Record<string, unknown>;
            } | undefined;
            if (!source) continue;
            const base = source.getUrls?.()?.[0] ?? source.getUrl?.();
            if (typeof base !== "string") continue;
            const params = source.getParams?.();
            if (!params) return [base];
            const url = new URL(base, window.location.href);
            for (const [key, value] of Object.entries(params)) {
                if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
            }
            // Only the tile placeholders are handed back decoded. Decoding the
            // whole url looks tidier and is wrong: a parameter value may hold a
            // `#` (a colour in an SLD document, say), and everything after it
            // then parses as a fragment — truncating the query on the next
            // rewrite and dragging the old value along behind it.
            return [url.href.replace(/%7B/g, '{').replace(/%7D/g, '}')];
        }
        return null;
    }

    private getOrCreateNativeSourceId(sourceConfig: SourceConfig): string {
        if (this.logicalSourceToNative.has(sourceConfig.id)) {
            return this.logicalSourceToNative.get(sourceConfig.id)!;
        }
        const nativeSourceId = `src-${sourceConfig.id}-${this.sourceIdCounter++}`;
        this.logicalSourceToNative.set(sourceConfig.id, nativeSourceId);
        return nativeSourceId;
    }

    /**
     * Check if a source URL uses the warpedmap:// protocol.
     */
    private isWarpedMapSource(sourceConfig: SourceConfig): boolean {
        if (sourceConfig.type === 'raster' && 'url' in sourceConfig) {
            const url = Array.isArray(sourceConfig.url) ? sourceConfig.url[0] : sourceConfig.url;
            return url.startsWith(WARPEDMAP_PROTOCOL);
        }
        return false;
    }

    /**
     * Parse a warpedmap:// URL and return the annotation URL.
     */
    private parseWarpedMapUrl(url: string): string {
        if (url.startsWith(WARPEDMAP_PROTOCOL)) {
            return 'https://' + url.slice(WARPEDMAP_PROTOCOL.length);
        }
        return url;
    }

    /**
     * Create and add a WarpedMapLayer for Allmaps georeferenced images.
     */
    private async addWarpedMapLayer(layerId: string, annotationUrl: string, insertIndex?: number): Promise<boolean> {
        const { WarpedMapLayer } = await import('@allmaps/openlayers');

        // Create a unique layer ID for the WarpedMapLayer
        const warpedLayerId = `warpedmap-${layerId}`;

        // Create and configure the WarpedMapLayer
        const warpedMapLayer = new WarpedMapLayer();

        // Compatibility shim: @allmaps/openlayers uses OL 8.x which lacks methods required by OL 10.x
        const layer = warpedMapLayer as any;
        if (typeof layer.getDeclutter !== 'function') {
            layer.getDeclutter = () => false;
        }
        if (typeof layer.renderDeferred !== 'function') {
            layer.renderDeferred = () => {};
        }

        // Add the layer to the map
        // Type assertion needed due to OL type version differences between project and @allmaps/openlayers
        this.addMapLayerAtIndex(warpedMapLayer as unknown as BaseLayer, insertIndex);

        // Load the georeference annotation
        await warpedMapLayer.addGeoreferenceAnnotationByUrl(annotationUrl);

        // Track the layer
        this.warpedMapLayers.set(layerId, warpedMapLayer);
        this.nativeLayerInstances.set(warpedLayerId, warpedMapLayer as unknown as BaseLayer);
        this.logicalToNative.set(layerId, [warpedLayerId]);

        return true;
    }

    async addLayer(layerConfig: AnyLayerConfig, options?: LayerInsertOptions): Promise<boolean> {
        const layerId = layerConfig.id;
        const insertIndex = this.resolveInsertIndex(options);

        if (layerConfig.type === 'allmaps') {
            return this.addWarpedMapLayer(layerId, layerConfig.annotation, insertIndex);
        }

        if (layerConfig.type === 'style') {
            const spec = normalizeCompositeLayer(layerConfig);
            if (!spec) return false;
            return this.addCompositeLayer(spec, options);
        }

        // StandardLayerConfig
        const stdLayer = layerConfig as StandardLayerConfig;
        if (!stdLayer.source) return false;

        const rawSourceDef = (layerConfig as any).sources?.[stdLayer.source as string];
        const sourceConfig = rawSourceDef ? normalizeRawSource(stdLayer.source as string, rawSourceDef) : null;
        if (!sourceConfig) return false;

        // Legacy warpedmap:// support
        if (this.isWarpedMapSource(sourceConfig)) {
            const url = Array.isArray((sourceConfig as any).url) ? (sourceConfig as any).url[0] : (sourceConfig as any).url;
            const annotationUrl = this.parseWarpedMapUrl(url);
            return this.addWarpedMapLayer(layerId, annotationUrl, insertIndex);
        }

        const nativeSourceId = this.getOrCreateNativeSourceId(sourceConfig);
        const nativeLayerIds: string[] = [];
        const nativeLayerId = `${layerId}-${sourceConfig.id}-${stdLayer.type}`;

        if (!this.nativeLayerInstances.has(nativeLayerId)) {
            const layer = await this.createLayer(nativeLayerId, stdLayer, sourceConfig);
            if (layer) {
                (layer as any).__mapLayerId = layerId;
                this.addMapLayerAtIndex(layer, insertIndex);
                this.nativeLayerInstances.set(nativeLayerId, layer);
                // Cached for the same reason a composite sublayer is: rebuilding
                // the layer for a style edit needs the spec and the source it was
                // built from, and nothing else keeps them.
                this.compositeSubLayerCache.set(nativeLayerId, { spec: stdLayer as SubLayerSpec, sourceConfig });
            }
        }
        nativeLayerIds.push(nativeLayerId);
        this.nativeLayerToSource.set(nativeLayerId, nativeSourceId);

        this.logicalToNative.set(layerId, this.mergeNativeLayerIds(layerId, nativeLayerIds));
        return nativeLayerIds.length > 0;
    }

    async addCompositeLayer(spec: NormalizedCompositeSpec, options?: LayerInsertOptions): Promise<boolean> {
        const layerId = spec.styleId;
        let insertIndex = this.resolveInsertIndex(options);
        const layerConfig = spec.rawConfig;

        const nativeLayerIds: string[] = [];

        // Background sublayers have no source, so neither branch below (both keyed off
        // findNormalizedSource) would ever see them — handle them first, and first in the
        // stack (bottom), matching every fetched style's own layer order.
        for (const subLayer of spec.subLayers.filter((sl) => sl.type === 'background')) {
            const nativeLayerId = `${layerId}-${subLayer.id}`;
            if (!this.nativeLayerInstances.has(nativeLayerId)) {
                const layer = this.createBackgroundLayer(subLayer);
                (layer as any).__mapLayerId = layerId;
                insertIndex = this.addMapLayerAtIndex(layer, insertIndex);
                this.nativeLayerInstances.set(nativeLayerId, layer);
            }
            nativeLayerIds.push(nativeLayerId);
        }

        // Check for style-backed vector tile (needs stylefunction) — requires the
        // raw config to rebuild a full GL-style document for `stylefunction`.
        const vectorSources = spec.sources.filter((s) => s.config.type === 'vector');
        if (vectorSources.length > 0 && typeof spec.metadata?.styleUrl === 'string') {
            // Add raster sublayers first so they appear below the vector tile layer.
            const rasterSubLayers = spec.subLayers.filter((sl) => sl.type === 'raster');
            for (const subLayer of rasterSubLayers) {
                const source = findNormalizedSource(spec, subLayer.source);
                if (!source || source.config.type !== 'raster') continue;
                const nativeLayerId = `${layerId}-${subLayer.id}`;
                if (!this.nativeLayerInstances.has(nativeLayerId)) {
                    const layer = await this.createLayer(nativeLayerId, subLayer, source.config);
                    if (layer) {
                        (layer as any).__mapLayerId = layerId;
                        insertIndex = this.addMapLayerAtIndex(layer, insertIndex);
                        this.nativeLayerInstances.set(nativeLayerId, layer);
                        this.compositeSubLayerCache.set(nativeLayerId, { spec: subLayer, sourceConfig: source.config });
                        this.nativeLayerToSource.set(nativeLayerId, this.getOrCreateNativeSourceId(source.config));
                    }
                }
                nativeLayerIds.push(nativeLayerId);
            }
            for (const vectorSource of vectorSources) {
                if (!this.isStyleBackedVectorSource(layerConfig, vectorSource.config)) continue;
                const nativeSourceId = this.getOrCreateNativeSourceId(vectorSource.config);
                const nativeLayerId = `${layerId}-${vectorSource.config.id}-vector-style`;
                if (!this.nativeLayerInstances.has(nativeLayerId)) {
                    const created = await this.createStyleBackedVectorTileLayer(nativeLayerId, layerConfig, vectorSource.config as SourceConfig & { type: 'vector' });
                    if (!created) return false;
                    const { layer, mapboxLayerIds, spriteResources } = created;
                    (layer as any).__mapLayerId = layerId;
                    insertIndex = this.addMapLayerAtIndex(layer, insertIndex);
                    this.nativeLayerInstances.set(nativeLayerId, layer);
                    this.styleBackedLayerCache.set(nativeLayerId, {
                        layer,
                        layerConfig: layerConfig as CompositeStyleLayerConfig,
                        sourceConfig: vectorSource.config as SourceConfig & { type: 'vector' },
                        mapboxLayerIds,
                        spriteResources,
                    });
                }
                nativeLayerIds.push(nativeLayerId);
                this.nativeLayerToSource.set(nativeLayerId, nativeSourceId);
            }
        } else {
            // Add sub-layers individually using their already-derived stable ids
            for (const subLayer of spec.subLayers) {
                const source = findNormalizedSource(spec, subLayer.source);
                if (!source) continue;

                const nativeSourceId = this.getOrCreateNativeSourceId(source.config);
                const nativeLayerId = `${layerId}-${subLayer.id}`;

                if (!this.nativeLayerInstances.has(nativeLayerId)) {
                    const layer = await this.createLayer(nativeLayerId, subLayer, source.config);
                    if (layer) {
                        (layer as any).__mapLayerId = layerId;
                        insertIndex = this.addMapLayerAtIndex(layer, insertIndex);
                        this.nativeLayerInstances.set(nativeLayerId, layer);
                        this.compositeSubLayerCache.set(nativeLayerId, { spec: subLayer, sourceConfig: source.config });
                    }
                }
                nativeLayerIds.push(nativeLayerId);
                this.nativeLayerToSource.set(nativeLayerId, nativeSourceId);
            }
        }

        this.logicalToNative.set(layerId, this.mergeNativeLayerIds(layerId, nativeLayerIds));
        return nativeLayerIds.length > 0;
    }

    updateLayerStyle(styleId: string, subLayerId: string, partialPaint: Record<string, unknown>): boolean {
        const nativeLayerId = `${styleId}-${subLayerId}`;
        if (this.rebuildWithPaint(nativeLayerId, partialPaint)) return true;

        // A standard (non-composite) layer is registered under
        // `${layerId}-${sourceId}-${type}`, not under `${styleId}-${subLayerId}`,
        // so the lookup above cannot find it. The legend addresses such a layer
        // with subLayerId === layerId (it has no sublayers), and without this
        // branch every colour and opacity edit on one — a geoprocessing result,
        // for instance — was silently dropped. MapLibre has had the same branch
        // all along.
        if (styleId === subLayerId && this.updateStandardLayerStyle(styleId, partialPaint)) return true;

        return this.updateStyleBackedSubLayer(styleId, subLayerId, partialPaint);
    }

    /** Which native layer of a multi-type standard layer a paint key belongs to.
     *  Mirrors the MapLibre service's rule, since both name their native layers
     *  after the sublayer type. */
    private static layerTypeForKey(key: string): string {
        if (key.startsWith('fill-extrusion')) return 'fill-extrusion';
        if (key.startsWith('text-') || key.startsWith('icon-')) return 'symbol';
        return key.split('-')[0];
    }

    private updateStandardLayerStyle(layerId: string, partialPaint: Record<string, unknown>): boolean {
        let updated = false;
        for (const nativeId of this.logicalToNative.get(layerId) ?? []) {
            // Each key goes only to the native layer of its own type, so setting
            // 'line-color' on a layer drawn as fill + line does not rebuild the
            // fill with a paint property it cannot use.
            const forThisLayer = Object.fromEntries(
                Object.entries(partialPaint).filter(([key]) =>
                    nativeId.endsWith(`-${MapLayerService.layerTypeForKey(key)}`)),
            );
            if (Object.keys(forThisLayer).length === 0) continue;
            if (this.rebuildWithPaint(nativeId, forThisLayer)) updated = true;
        }
        return updated;
    }

    /**
     * Re-creates one native layer with `partialPaint` merged into its spec, in
     * place in the layer stack. OpenLayers has no `setPaintProperty`: a GL paint
     * spec becomes an OL style function at construction, so changing one means
     * building the layer again.
     */
    private rebuildWithPaint(nativeLayerId: string, partialPaint: Record<string, unknown>): boolean {
        const cached = this.compositeSubLayerCache.get(nativeLayerId);
        const oldLayer = this.nativeLayerInstances.get(nativeLayerId);
        if (!cached || !oldLayer) return false;

        const mergedSpec: SubLayerSpec = { ...cached.spec, paint: { ...(cached.spec.paint ?? {}), ...partialPaint } };

        // A GeoJSON layer is restyled where it stands. Rebuilding it made a new
        // source, which fetched and parsed the whole file again on every paint
        // edit — for the sea level tool, on every step of the slider.
        if (cached.sourceConfig.type === 'geojson' && oldLayer instanceof VectorLayer
            && ['fill', 'line', 'circle', 'symbol'].includes(mergedSpec.type)) {
            this.applyGeoJSONStyle(oldLayer as VectorLayer<VectorSource>, nativeLayerId,
                cached.sourceConfig as SourceConfig & { type: 'geojson' }, mergedSpec);
            this.compositeSubLayerCache.set(nativeLayerId, { spec: mergedSpec, sourceConfig: cached.sourceConfig });
            return true;
        }

        const index = this.findLayerIndexByInstance(oldLayer);

        this.createLayer(nativeLayerId, mergedSpec, cached.sourceConfig).then((newLayer) => {
            if (!newLayer) return;
            (newLayer as any).__mapLayerId = (oldLayer as any).__mapLayerId;
            const layers = this.map.getLayers();
            const currentIndex = this.findLayerIndexByInstance(oldLayer);
            if (currentIndex >= 0) {
                layers.removeAt(currentIndex);
                layers.insertAt(currentIndex, newLayer);
            } else if (index >= 0) {
                layers.insertAt(Math.min(index, layers.getLength()), newLayer);
            } else {
                this.map.addLayer(newLayer);
            }
            this.nativeLayerInstances.set(nativeLayerId, newLayer);
            this.compositeSubLayerCache.set(nativeLayerId, { spec: mergedSpec, sourceConfig: cached.sourceConfig });
        });
        return true;
    }

    /**
     * Updates a single GL-style sub-layer (by id) within a style-backed vector tile layer
     * (a whole external style rendered as one `VectorTileLayer` via `stylefunction`).
     * Mutates the cached layer config in place and re-runs `stylefunction` to refresh rendering.
     */
    private updateStyleBackedSubLayer(styleId: string, subLayerId: string, partialPaint: Record<string, unknown>): boolean {
        for (const [nativeLayerId, entry] of this.styleBackedLayerCache) {
            if (!nativeLayerId.startsWith(`${styleId}-`)) continue;

            const target = (entry.layerConfig.layers ?? []).find((l) => l.id === subLayerId);
            if (!target) continue;

            for (const [key, value] of Object.entries(partialPaint)) {
                if (MapLayerService.LAYOUT_KEYS.has(key)) {
                    target.layout = { ...(target.layout ?? {}), [key]: value };
                } else {
                    target.paint = { ...(target.paint ?? {}), [key]: value };
                }
            }

            const glStyle = this.buildStyleBackedGlStyle(entry.layerConfig, entry.sourceConfig);
            stylefunction(
                entry.layer,
                glStyle,
                entry.mapboxLayerIds,
                undefined,
                entry.spriteResources?.spriteData,
                entry.spriteResources?.spriteImageUrl,
            );
            entry.layer.changed();
            return true;
        }
        return false;
    }

    private mergeNativeLayerIds(layerId: string, nativeLayerIds: string[]): string[] {
        const existing = this.logicalToNative.get(layerId) ?? [];
        return Array.from(new Set([...existing, ...nativeLayerIds]));
    }

    private isStyleBackedVectorSource(layerConfig: AnyLayerConfig, sourceConfig: SourceConfig): sourceConfig is SourceConfig & { type: 'vector' } {
        const metadata = layerConfig?.metadata;
        return sourceConfig.type === 'vector'
            && typeof (metadata as any)?.styleUrl === 'string'
            && layerConfig.type === 'style'
            && Array.isArray((layerConfig as CompositeStyleLayerConfig).layers)
            && ((layerConfig as CompositeStyleLayerConfig).layers!.length > 0);
    }

    private async createStyleBackedVectorTileLayer(
        layerId: string,
        layerConfig: AnyLayerConfig,
        sourceConfig: SourceConfig & { type: 'vector' }
    ): Promise<{
        layer: VectorTileLayer;
        mapboxLayerIds: string | string[];
        spriteResources: { spriteData: Record<string, unknown>; spriteImageUrl: string } | null;
    } | null> {
        const resolvedSource = await this.resolveVectorTileSourceInfo(sourceConfig);
        if (!resolvedSource) {
            return null;
        }

        const { urlTemplate, minZoom: vectorMinZoom, maxZoom: vectorMaxZoom, tileLoadFunction } = resolvedSource;

        const source = new VectorTileSource({
            format: new MVT(),
            ...(tileLoadFunction ? { tileLoadFunction } : {}),
            attributions: sourceConfig.attribution,
            ...(vectorMinZoom !== undefined ? { minZoom: vectorMinZoom } : {}),
            ...(vectorMaxZoom !== undefined ? { maxZoom: vectorMaxZoom } : {}),
            ...(vectorMaxZoom !== undefined
                ? { tileUrlFunction: this.createClampedVectorTileUrlFunction(urlTemplate, vectorMaxZoom) }
                : { url: urlTemplate }),
        });

        const layer = new VectorTileLayer({
            source,
            declutter: true,
        });

        const glStyle = this.buildStyleBackedGlStyle(layerConfig, sourceConfig);
        const spriteResources = await this.resolveStyleSpriteResources(((layerConfig as any)?.metadata ?? {}) as Record<string, unknown>);
        const subLayers = layerConfig.type === 'style' ? ((layerConfig as CompositeStyleLayerConfig).layers ?? []) : [];
        const mapboxLayerIds = subLayers
            .map((entry) => typeof entry.id === 'string' ? entry.id : null)
            .filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);

        const resolvedMapboxLayerIds: string | string[] = mapboxLayerIds.length > 0 ? mapboxLayerIds : sourceConfig.id;

        stylefunction(
            layer,
            glStyle,
            resolvedMapboxLayerIds,
            undefined,
            spriteResources?.spriteData,
            spriteResources?.spriteImageUrl,
        );

        (layer as any).__layerId = layerId;
        return { layer, mapboxLayerIds: resolvedMapboxLayerIds, spriteResources: spriteResources ?? null };
    }

    private buildStyleBackedGlStyle(layerConfig: AnyLayerConfig, sourceConfig: SourceConfig & { type: 'vector' }): Record<string, unknown> {
        const metadata = ((layerConfig as any)?.metadata ?? {}) as Record<string, unknown>;
        const styleLayers: SubLayerSpec[] = layerConfig.type === 'style' ? ((layerConfig as CompositeStyleLayerConfig).layers ?? []) : [];
        const sourceDefinition: Record<string, unknown> = {
            type: 'vector',
        };

        if (typeof sourceConfig.url === 'string' && sourceConfig.url.length > 0) {
            sourceDefinition.url = sourceConfig.url;
        }

        const sourceTiles = Array.isArray((sourceConfig as any).tiles)
            ? (sourceConfig as any).tiles.filter((entry: unknown): entry is string => typeof entry === 'string' && entry.length > 0)
            : [];
        if (sourceTiles.length > 0) {
            sourceDefinition.tiles = sourceTiles;
        }

        if (typeof (sourceConfig as any).minzoom === 'number') {
            sourceDefinition.minzoom = (sourceConfig as any).minzoom;
        }
        if (typeof (sourceConfig as any).attribution === 'string') {
            sourceDefinition.attribution = (sourceConfig as any).attribution;
        }

        return {
            version: 8,
            ...(typeof metadata.styleSpriteUrl === 'string' ? { sprite: metadata.styleSpriteUrl } : {}),
            ...(typeof metadata.styleGlyphsUrl === 'string' ? { glyphs: metadata.styleGlyphsUrl } : {}),
            sources: {
                [sourceConfig.id]: sourceDefinition,
            },
            layers: styleLayers.map((styleLayer) => ({
                id: styleLayer.id,
                type: styleLayer.type,
                source: sourceConfig.id,
                ...(typeof styleLayer['source-layer'] === 'string' ? { 'source-layer': styleLayer['source-layer'] } : {}),
                ...(typeof styleLayer.minzoom === 'number' ? { minzoom: styleLayer.minzoom } : {}),
                ...(typeof styleLayer.maxzoom === 'number' ? { maxzoom: styleLayer.maxzoom } : {}),
                ...(styleLayer.filter ? { filter: styleLayer.filter } : {}),
                ...(styleLayer.layout ? { layout: styleLayer.layout } : {}),
                ...(styleLayer.paint ? { paint: styleLayer.paint } : {}),
            })),
        };
    }

    private async resolveStyleSpriteResources(metadata: Record<string, unknown>): Promise<{
        spriteData: Record<string, unknown>;
        spriteImageUrl: string;
    } | null> {
        const styleSpriteUrl = typeof metadata.styleSpriteUrl === 'string' ? metadata.styleSpriteUrl : null;
        if (!styleSpriteUrl) {
            return null;
        }

        if (!this.spriteResourceCache.has(styleSpriteUrl)) {
            this.spriteResourceCache.set(styleSpriteUrl, (async () => {
                try {
                    const spriteJsonUrl = this.buildSpriteAssetUrl(styleSpriteUrl, '.json');
                    const response = await fetch(spriteJsonUrl);
                    if (!response.ok) {
                        return null;
                    }

                    const spriteJson = await response.json();
                    if (typeof spriteJson !== 'object' || spriteJson === null || Array.isArray(spriteJson)) {
                        return null;
                    }

                    return {
                        spriteData: spriteJson as Record<string, unknown>,
                        spriteImageUrl: this.buildSpriteAssetUrl(styleSpriteUrl, '.png'),
                    };
                } catch {
                    return null;
                }
            })());
        }

        return this.spriteResourceCache.get(styleSpriteUrl) ?? null;
    }

    private buildSpriteAssetUrl(baseUrl: string, extension: '.json' | '.png'): string {
        try {
            const url = new URL(baseUrl);
            if (!url.pathname.endsWith(extension)) {
                url.pathname = `${url.pathname}${extension}`;
            }
            return url.toString();
        } catch {
            return baseUrl.endsWith(extension) ? baseUrl : `${baseUrl}${extension}`;
        }
    }

    private async createLayer(layerId: string, style: SubLayerSpec, sourceConfig: SourceConfig): Promise<BaseLayer | null> {
        const layer = await this.buildLayer(layerId, style, sourceConfig);
        // OpenLayers counts zoom in 256-px world tiles, one more than a style does. It leaves out the
        // lower limit itself and takes in the upper one, where a style does the opposite.
        const limit = (zoom: number) => zoom + 1 - 1e-6;
        if (typeof style.minzoom === 'number') layer?.setMinZoom(limit(style.minzoom));
        if (typeof style.maxzoom === 'number') layer?.setMaxZoom(limit(style.maxzoom));
        return layer;
    }

    private async buildLayer(
        layerId: string,
        style: SubLayerSpec,
        sourceConfig: SourceConfig
    ): Promise<BaseLayer | null> {
        // Raster layers
        if (style.type === 'raster' && sourceConfig.type === 'raster') {
            const archiveUrl = Array.isArray(sourceConfig.url) ? sourceConfig.url[0] : sourceConfig.url;
            if (typeof archiveUrl === 'string' && isReprojectUrl(archiveUrl)) {
                return this.createReprojectRasterLayer(layerId, archiveUrl, sourceConfig, style);
            }
            if (archiveProtocolOf(archiveUrl)) {
                return this.createArchiveRasterLayer(layerId, archiveUrl, sourceConfig, style);
            }
            if (sourceConfig.service === 'xyz') {
                return this.createXYZLayer(layerId, sourceConfig, style);
            } else if (sourceConfig.service === 'wms') {
                return this.createWMSLayer(layerId, sourceConfig as WMSSourceConfig, style);
            }
        }
        // Vector/GeoJSON layers
        else if (['fill', 'line', 'circle', 'symbol'].includes(style.type) && sourceConfig.type === 'geojson') {
            return this.createGeoJSONLayer(layerId, sourceConfig, style);
        } else if (['fill', 'line', 'circle', 'symbol'].includes(style.type) && sourceConfig.type === 'vector') {
            return this.createVectorTileLayer(layerId, sourceConfig, style);
        } else if (style.type === 'hillshade' && sourceConfig.type === 'raster-dem' && archiveProtocolOf((sourceConfig as any).url) === 'cog') {
            return this.createCogHillshadeLayer(layerId, (sourceConfig as any).url, sourceConfig, style);
        } else if (style.type === 'hillshade' && sourceConfig.type === 'raster-dem' && sourceConfig.tiles?.length) {
            return this.createTileHillshadeLayer(layerId, sourceConfig, style);
        }
        return null;
    }

    /**
     * `background` sublayers (a solid `background-color` fill, common in every fetched remote
     * style) have no source at all — OL has no native "solid color" layer type, so this fakes
     * one with a single polygon feature covering the full Web Mercator world extent.
     */
    private createBackgroundLayer(style: SubLayerSpec): VectorLayer<VectorSource> {
        const WORLD_EXTENT_3857 = 20037508.342789244;
        const ring = [
            [-WORLD_EXTENT_3857, -WORLD_EXTENT_3857],
            [WORLD_EXTENT_3857, -WORLD_EXTENT_3857],
            [WORLD_EXTENT_3857, WORLD_EXTENT_3857],
            [-WORLD_EXTENT_3857, WORLD_EXTENT_3857],
            [-WORLD_EXTENT_3857, -WORLD_EXTENT_3857],
        ];
        const paint = (style.paint as any) ?? {};
        const color = typeof paint['background-color'] === 'string' ? paint['background-color'] : '#ffffff';
        const feature = new Feature({ geometry: new Polygon([ring]) });
        feature.setStyle(new Style({ fill: new Fill({ color }) }));
        const source = new VectorSource({ features: [feature] });
        return new VectorLayer({
            source,
            opacity: this.getLiteralNumberValue(paint['background-opacity'], 1)
        });
    }

    private async resolveVectorTileUrl(sourceConfig: SourceConfig & { type: 'vector' }): Promise<string | null> {
        const resolved = await this.resolveVectorTileSourceInfo(sourceConfig);
        return resolved?.urlTemplate ?? null;
    }

    private async resolveVectorTileSourceInfo(sourceConfig: SourceConfig & { type: 'vector' }): Promise<{
        urlTemplate: string;
        minZoom?: number;
        maxZoom?: number;
        /** Set for a `pmtiles://` archive, whose tiles are read rather than fetched. */
        tileLoadFunction?: (tile: import('ol/Tile').default, url: string) => void;
    } | null> {
        if (archiveProtocolOf(sourceConfig.url) === 'pmtiles') {
            const { pmtilesVectorTileInfo } = await import('./archive-layers');
            return pmtilesVectorTileInfo(sourceConfig.url as string);
        }
        const configuredMinZoom = typeof (sourceConfig as any).minzoom === 'number' ? (sourceConfig as any).minzoom : undefined;
        const configuredMaxZoom = typeof (sourceConfig as any).maxzoom === 'number' ? (sourceConfig as any).maxzoom : undefined;
        const declaredTiles = Array.isArray((sourceConfig as any).tiles)
            ? (sourceConfig as any).tiles.filter((entry: unknown): entry is string => typeof entry === 'string')
            : [];
        if (declaredTiles.length > 0) {
            return {
                urlTemplate: declaredTiles[0],
                ...(configuredMinZoom !== undefined ? { minZoom: configuredMinZoom } : {}),
                ...(configuredMaxZoom !== undefined ? { maxZoom: configuredMaxZoom } : {}),
            };
        }

        const rawUrl = sourceConfig.url;
        if (typeof rawUrl !== 'string' || rawUrl.length === 0) {
            return null;
        }

        if (rawUrl.includes('{z}') && rawUrl.includes('{x}') && rawUrl.includes('{y}')) {
            return {
                urlTemplate: rawUrl,
                ...(configuredMinZoom !== undefined ? { minZoom: configuredMinZoom } : {}),
                ...(configuredMaxZoom !== undefined ? { maxZoom: configuredMaxZoom } : {}),
            };
        }

        try {
            const response = await fetch(rawUrl);
            if (!response.ok) {
                return null;
            }
            const tileJson = await response.json();
            if (Array.isArray(tileJson?.tiles)) {
                const firstTemplate = tileJson.tiles.find((entry: unknown) => typeof entry === 'string');
                if (typeof firstTemplate === 'string') {
                    return {
                        urlTemplate: firstTemplate,
                        ...(configuredMinZoom !== undefined
                            ? { minZoom: configuredMinZoom }
                            : typeof tileJson?.minzoom === 'number'
                                ? { minZoom: tileJson.minzoom }
                                : {}),
                        ...(configuredMaxZoom !== undefined
                            ? { maxZoom: configuredMaxZoom }
                            : typeof tileJson?.maxzoom === 'number'
                                ? { maxZoom: tileJson.maxzoom }
                                : {}),
                    };
                }
            }
        } catch {
            return null;
        }

        return null;
    }

    private createClampedVectorTileUrlFunction(urlTemplate: string, maxZoom: number) {
        const baseUrlFunction = createFromTemplate(urlTemplate, null);

        return (tileCoord: TileCoord, pixelRatio: number, projection: Projection) => {
            if (!tileCoord || tileCoord.length < 3) {
                return undefined;
            }

            const [z, x, y] = tileCoord;
            if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z <= maxZoom) {
                return baseUrlFunction(tileCoord, pixelRatio, projection);
            }

            const scale = 2 ** (z - maxZoom);
            const parentTileCoord: TileCoord = [
                maxZoom,
                Math.floor(x / scale),
                Math.floor(y / scale),
            ];

            return baseUrlFunction(parentTileCoord, pixelRatio, projection);
        };
    }

    /** Builds a tileUrlFunction for WMS-tile-cache style templates using `{bbox-epsg-3857}`
     *  (a MapLibre/Mapbox raster-source convention OL's XYZ source doesn't natively expand). */
    private createBboxTileUrlFunction(urlTemplates: string[]) {
        const tileGrid = createXYZ();

        return (tileCoord: TileCoord) => {
            if (!tileCoord || tileCoord.length < 3) {
                return undefined;
            }
            const [, x, y] = tileCoord;
            const extent = tileGrid.getTileCoordExtent(tileCoord);
            const bbox = extent.join(',');
            const index = Math.abs(x + y) % urlTemplates.length;
            return urlTemplates[index].replace('{bbox-epsg-3857}', bbox);
        };
    }

    private getLiteralNumberValue(value: unknown, fallback: number): number {
        return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    }

    /**
     * `raster-opacity` can be a zoom-interpolated expression (e.g. a shaded-relief fade), not
     * just a literal number. OL's `layer.opacity` is a static value, so — unlike MapLibre,
     * which re-evaluates paint expressions every frame — it needs a resolution-change listener
     * to keep it in sync with the current zoom. This also has to account for the layer
     * transparency slider's factor (`setLayerOpacity`), which multiplies on top of this
     * authored base rather than replacing it — otherwise zooming after moving the slider
     * would snap back to the raw authored value and undo the slider.
     */
    private bindDynamicRasterOpacity(layer: BaseLayer, nativeLayerId: string, rasterOpacity: unknown): void {
        this.rasterOpacityAuthored.set(nativeLayerId, rasterOpacity);
        this.applyRasterOpacity(nativeLayerId);
        if (typeof rasterOpacity !== 'object' || rasterOpacity === null) return;
        const view = this.map.getView();
        view.on('change:resolution', () => this.applyRasterOpacity(nativeLayerId));
    }

    private applyRasterOpacity(nativeLayerId: string): void {
        const instance = this.nativeLayerInstances.get(nativeLayerId);
        const authored = this.rasterOpacityAuthored.get(nativeLayerId);
        if (!instance || authored === undefined) return;
        const factor = this.rasterOpacityFactor.get(nativeLayerId) ?? 1;
        const zoom = this.map.getView().getZoom() ?? 0;
        const base = typeof authored === 'number' ? authored : evaluateNumber(authored, { properties: {} }, zoom, 1);
        instance.setOpacity(base * factor);
    }

    private createVectorTileLayer(
        layerId: string,
        sourceConfig: SourceConfig & { type: 'vector' },
        style: SubLayerSpec
    ): Promise<BaseLayer | null> {
        return this.resolveVectorTileSourceInfo(sourceConfig).then((resolvedSource) => {
            if (!resolvedSource) {
                return null;
            }

            const { urlTemplate, minZoom: vectorMinZoom, maxZoom: vectorMaxZoom, tileLoadFunction } = resolvedSource;
            const source = new VectorTileSource({
                format: new MVT(),
                ...(tileLoadFunction ? { tileLoadFunction } : {}),
                attributions: sourceConfig.attribution,
                ...(vectorMinZoom !== undefined ? { minZoom: vectorMinZoom } : {}),
                ...(vectorMaxZoom !== undefined ? { maxZoom: vectorMaxZoom } : {}),
                ...(vectorMaxZoom !== undefined
                    ? { tileUrlFunction: this.createClampedVectorTileUrlFunction(urlTemplate, vectorMaxZoom) }
                    : { url: urlTemplate }),
            });

            const layer = new VectorTileLayer({
                source,
                minZoom: style.minzoom,
                maxZoom: style.maxzoom,
            });

            const glSourceId = layerId;
            const glLayerId = style.id ?? layerId;
            const glStyle = {
                version: 8,
                sources: {
                    [glSourceId]: { type: 'vector', tiles: [urlTemplate] }
                },
                layers: [{
                    ...style,
                    id: glLayerId,
                    source: glSourceId,
                }]
            };

            stylefunction(layer as any, glStyle, [glLayerId]);

            (layer as any).__layerId = layerId;
            return layer;
        });
    }

    /** `pmtiles://` or `cog://` raster, built in its own module so its libraries load only when used. */
    private async createArchiveRasterLayer(layerId: string, url: string, sourceConfig: SourceConfig & { type: 'raster' }, style: SubLayerSpec): Promise<BaseLayer> {
        const { createCogLayer, createPmtilesRasterLayer } = await import('./archive-layers');
        const options = {
            crs: (sourceConfig as { crs?: string }).crs,
            attribution: sourceConfig.attribution,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            opacity: this.getLiteralNumberValue((style.paint as any)?.['raster-opacity'], 1),
        };
        const layer = archiveProtocolOf(url) === 'cog' ? await createCogLayer(url, options) : createPmtilesRasterLayer(url, options);
        this.bindDynamicRasterOpacity(layer as any, layerId, (style.paint as any)?.['raster-opacity']);
        (layer as any).__layerId = layerId;
        return layer;
    }

    /** `reproject://` raster tiles in another CRS; OpenLayers reprojects them itself. */
    private async createReprojectRasterLayer(layerId: string, url: string, sourceConfig: SourceConfig & { type: 'raster' }, style: SubLayerSpec): Promise<BaseLayer> {
        const { createReprojectLayer } = await import('./reproject-layer');
        const layer = await createReprojectLayer(url, {
            attribution: sourceConfig.attribution,
            bounds: sourceConfig.bounds,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            opacity: this.getLiteralNumberValue((style.paint as any)?.['raster-opacity'], 1),
        });
        this.bindDynamicRasterOpacity(layer as any, layerId, (style.paint as any)?.['raster-opacity']);
        (layer as any).__layerId = layerId;
        return layer;
    }

    /** A `cog://<file>#dem` elevation model shaded on the GPU, as MapLibre's `hillshade` layer does. */
    private async createCogHillshadeLayer(layerId: string, url: string, sourceConfig: SourceConfig, style: SubLayerSpec): Promise<BaseLayer> {
        const { createCogHillshadeLayer } = await import('./hillshade');
        const paint = (style.paint ?? {}) as Record<string, unknown>;
        const layer = await createCogHillshadeLayer(archiveFileUrl(url), {
            attribution: (sourceConfig as any).attribution,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            ...this.hillshadePaint(paint),
        });
        (layer as any).__layerId = layerId;
        return layer;
    }

    /** The `hillshade` paint properties both hillshade layers read; expressions fall back to MapLibre's defaults. */
    private hillshadePaint(paint: Record<string, unknown>) {
        const color = (value: unknown) => (typeof value === 'string' ? value : undefined);
        return {
            exaggeration: this.getLiteralNumberValue(paint['hillshade-exaggeration'], 0.5),
            illuminationDirection: this.getLiteralNumberValue(paint['hillshade-illumination-direction'], 335),
            illuminationAnchor: paint['hillshade-illumination-anchor'] === 'map' ? 'map' as const : 'viewport' as const,
            shadowColor: color(paint['hillshade-shadow-color']),
            highlightColor: color(paint['hillshade-highlight-color']),
            accentColor: color(paint['hillshade-accent-color']),
        };
    }

    /** A `raster-dem` source's terrarium or mapbox RGB tiles, shaded on the GPU as MapLibre's `hillshade` layer does. */
    private async createTileHillshadeLayer(layerId: string, sourceConfig: SourceConfig & { type: 'raster-dem' }, style: SubLayerSpec): Promise<BaseLayer> {
        const { createTileHillshadeLayer } = await import('./hillshade');
        const paint = (style.paint ?? {}) as Record<string, unknown>;
        const layer = createTileHillshadeLayer(sourceConfig.tiles, {
            attribution: sourceConfig.attribution,
            encoding: sourceConfig.encoding,
            tileSize: sourceConfig.tileSize,
            sourceMaxZoom: sourceConfig.maxzoom,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            ...this.hillshadePaint(paint),
        });
        (layer as any).__layerId = layerId;
        return layer;
    }

    private createXYZLayer(
        layerId: string,
        sourceConfig: SourceConfig & { type: 'raster'; service: 'xyz' },
        style: SubLayerSpec
    ): TileLayer<XYZ> {
        const urls = Array.isArray(sourceConfig.url) ? sourceConfig.url : [sourceConfig.url];

        const source = urls.some((u) => u.includes('{bbox-epsg-3857}'))
            ? new XYZ({
                tileUrlFunction: this.createBboxTileUrlFunction(urls),
                tileSize: sourceConfig.tileSize,
                attributions: sourceConfig.attribution,
                minZoom: sourceConfig.minzoom,
                maxZoom: sourceConfig.maxzoom
            })
            : new XYZ({
                urls,
                tileSize: sourceConfig.tileSize,
                attributions: sourceConfig.attribution,
                minZoom: sourceConfig.minzoom,
                maxZoom: sourceConfig.maxzoom
            });

        const layer = new TileLayer({
            source,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            opacity: this.getLiteralNumberValue((style.paint as any)?.['raster-opacity'], 1)
        });
        this.bindDynamicRasterOpacity(layer, layerId, (style.paint as any)?.["raster-opacity"]);

        (layer as any).__layerId = layerId;
        return layer;
    }

    private createWMSLayer(
        layerId: string,
        sourceConfig: WMSSourceConfig,
        style: SubLayerSpec
    ): BaseLayer {
        const fullUrl = Array.isArray(sourceConfig.url) ? sourceConfig.url[0] : sourceConfig.url;

        // Discovered/ad-hoc WMS layers (layer-discovery.ts) hand us an already-complete GetMap
        // URL template built for MapLibre (with a literal `{bbox-epsg-3857}` placeholder baked
        // into its query string), not a bare WMS endpoint. ImageWMS/TileWMS below always add
        // their OWN uppercase BBOX/WIDTH/HEIGHT on request — since query keys are case-sensitive,
        // the server then sees both our lowercase baked-in params AND OL's uppercase ones
        // (including the still-unsubstituted literal `bbox={bbox-epsg-3857}`), which trips a
        // WMS 500. Treat it as an already-built template instead, same as the XYZ bbox path.
        if (fullUrl.includes('{bbox-epsg-3857}')) {
            return this.createXYZLayer(layerId, sourceConfig as unknown as SourceConfig & { type: 'raster'; service: 'xyz' }, style);
        }

        // Parse URL and extract all existing parameters
        const { baseUrl, params } = this.parseUrlParams(fullUrl);

        // Add additional WMS parameters only if not already present (case-insensitive check)
        const paramsLower = new Set(Object.keys(params).map(k => k.toLowerCase()));

        if (!paramsLower.has('format')) {
            params['FORMAT'] = sourceConfig.format || 'image/png';
        }
        if (!paramsLower.has('transparent')) {
            params['TRANSPARENT'] = sourceConfig.transparent !== false ? 'true' : 'false';
        }
        if (sourceConfig.layers && !paramsLower.has('layers')) {
            params['LAYERS'] = sourceConfig.layers;
        }
        if (sourceConfig.styles && !paramsLower.has('styles')) {
            params['STYLES'] = sourceConfig.styles;
        }
        if (sourceConfig.version && !paramsLower.has('version')) {
            params['VERSION'] = sourceConfig.version;
        }

        let layer: BaseLayer;

        // Use TileWMS if tileSize is defined (for browser caching), otherwise ImageWMS
        if (sourceConfig.tileSize) {
            const tileGrid = createXYZ({
                tileSize: sourceConfig.tileSize,
                minZoom: sourceConfig.minzoom,
                maxZoom: sourceConfig.maxzoom
            });

            const source = new TileWMS({
                url: baseUrl,
                params,
                attributions: sourceConfig.attribution,
                tileGrid
            });

            layer = new TileLayer({
                source,
                minZoom: style.minzoom,
                maxZoom: style.maxzoom,
                opacity: this.getLiteralNumberValue((style.paint as any)?.['raster-opacity'], 1)
            });
        } else {
            const source = new ImageWMS({
                url: baseUrl,
                params,
                attributions: sourceConfig.attribution,
                ratio: 1
            });

            layer = new ImageLayer({
                source,
                minZoom: style.minzoom,
                maxZoom: style.maxzoom,
                opacity: this.getLiteralNumberValue((style.paint as any)?.['raster-opacity'], 1)
            });
        }
        this.bindDynamicRasterOpacity(layer, layerId, (style.paint as any)?.["raster-opacity"]);

        (layer as any).__layerId = layerId;
        return layer;
    }

    /**
     * Parse URL into base URL and parameters object.
     * All original parameters are preserved.
     */
    private parseUrlParams(url: string): { baseUrl: string; params: Record<string, string> } {
        const questionIndex = url.indexOf('?');
        if (questionIndex === -1) {
            return { baseUrl: url, params: {} };
        }

        const baseUrl = url.substring(0, questionIndex);
        const queryString = url.substring(questionIndex + 1);
        const params: Record<string, string> = {};

        for (const param of queryString.split('&')) {
            const eqIndex = param.indexOf('=');
            if (eqIndex !== -1) {
                const key = param.substring(0, eqIndex);
                const value = decodeURIComponent(param.substring(eqIndex + 1));
                params[key] = value;
            } else if (param) {
                params[param] = '';
            }
        }

        return { baseUrl, params };
    }

    private createGeoJSONLayer(
        layerId: string,
        sourceConfig: SourceConfig & { type: 'geojson' },
        style: SubLayerSpec
    ): VectorLayer<VectorSource> {
        const nativeSourceId = this.getOrCreateNativeSourceId(sourceConfig);
        let source = this.geojsonSources.get(nativeSourceId);
        if (!source) {
            source = new VectorSource({
                features: typeof sourceConfig.data === 'string'
                    ? undefined
                    : new GeoJSON().readFeatures(sourceConfig.data, {
                        featureProjection: featureProjectionOf(this.map)
                    }),
                url: typeof sourceConfig.data === 'string' ? sourceConfig.data : undefined,
                format: typeof sourceConfig.data === 'string' ? new GeoJSON() : undefined,
                attributions: sourceConfig.attribution
            });
            this.geojsonSources.set(nativeSourceId, source);
        }

        // A filtered layer draws only what its filter can pass. OpenLayers
        // restyles a layer by running the style function over every feature of
        // its source, so with the shared source each class of a split layer paid
        // for all of them: 8 frames a second against 60 while the sea level tool
        // played. The style function still applies the real filter.
        const drawn = isSelectiveFilter(style.filter)
            ? this.filteredView(nativeSourceId, source, style.filter)
            : source;

        const layer = new VectorLayer({
            source: drawn,
            minZoom: style.minzoom,
            maxZoom: style.maxzoom,
            // Only what can collide is decluttered. A decluttered layer is
            // drawn in a deferred pass that re-executes every frame, so a fill
            // split into 51 class layers was redrawn 51 times over on every
            // frame of an animation that changed one of them.
            declutter: style.type === 'symbol' || style.type === 'circle'
        });

        this.applyGeoJSONStyle(layer, layerId, sourceConfig, style);
        (layer as any).__layerId = layerId;
        return layer;
    }

    /** A view of `shared` holding the features `filter` may pass, kept in step with it. */
    private filteredView(nativeSourceId: string, shared: VectorSource, filter: unknown): VectorSource {
        const key = JSON.stringify(filter);
        let views = this.geojsonViews.get(nativeSourceId);
        if (!views) {
            views = new Map();
            this.geojsonViews.set(nativeSourceId, views);
        }
        const existing = views.get(key);
        if (existing) return existing.source;

        const matches = (feature: Feature | undefined): feature is Feature =>
            !!feature && mayMatchFilter(filter, feature.getProperties());
        const view = new VectorSource({ features: shared.getFeatures().filter(matches) });
        // A load adds features one event at a time; they are handed on in one
        // batch, which is what makes adding 45 000 of them cheap.
        let pending: Feature[] = [];
        const flush = (): void => {
            const batch = pending;
            pending = [];
            view.addFeatures(batch);
        };
        const keys = [
            shared.on('addfeature', (event: any) => {
                if (!matches(event.feature)) return;
                if (pending.length === 0) queueMicrotask(flush);
                pending.push(event.feature);
            }),
            shared.on('removefeature', (event: any) => {
                if (event.feature && view.hasFeature(event.feature)) view.removeFeature(event.feature);
            }),
            shared.on('clear', () => {
                pending = [];
                view.clear(true);
            }),
        ];
        views.set(key, { source: view, keys });
        this.ensureLoaded(shared);
        return view;
    }

    /**
     * Starts loading a url-backed source. A source loads when a layer draws it,
     * and one drawn only through filtered views has no layer of its own.
     */
    private ensureLoaded(source: VectorSource): void {
        if (!source.getUrl() || (source as any).__webmapxLoadRequested) return;
        (source as any).__webmapxLoadRequested = true;
        const projection = getProjection(featureProjectionOf(this.map));
        if (projection) source.loadFeatures([-Infinity, -Infinity, Infinity, Infinity], 1, projection);
    }

    /** Every shared GeoJSON source, whether or not a layer draws it directly. */
    sharedVectorSources(): Iterable<VectorSource> {
        return this.geojsonSources.values();
    }

    /** The source a native layer's features belong to: the shared one, not its filtered view. */
    private featureSourceOf(nativeLayerId: string, layer: any): any {
        const nativeSourceId = this.nativeLayerToSource.get(nativeLayerId);
        return (nativeSourceId ? this.geojsonSources.get(nativeSourceId) : undefined) ?? layer?.getSource?.();
    }

    /**
     * Styles a GeoJSON layer from its GL spec. Also how a paint change reaches
     * an existing layer: the style function is replaced, the layer and its
     * source stay, so nothing is fetched, parsed or projected again.
     */
    private applyGeoJSONStyle(
        layer: VectorLayer<VectorSource>,
        layerId: string,
        sourceConfig: SourceConfig & { type: 'geojson' },
        style: SubLayerSpec
    ): void {
        const glSourceId = layerId;
        const glLayerId = style.id ?? layerId;
        const glStyle = {
            version: 8,
            sources: {
                [glSourceId]: {
                    type: 'geojson',
                    data: sourceConfig.data ?? { type: 'FeatureCollection', features: [] }
                }
            },
            layers: [{
                ...style,
                id: glLayerId,
                source: glSourceId,
            }]
        };

        stylefunction(layer as any, glStyle, [glLayerId]);
    }

    moveLayer(layerId: string, beforeLayerId?: string | null): void {
        const nativeIds = this.logicalToNative.get(layerId) ?? [];
        const instances = nativeIds
            .map((id) => this.nativeLayerInstances.get(id))
            .filter((instance): instance is BaseLayer => !!instance);
        if (instances.length === 0) return;

        const collection = this.map.getLayers();
        let targetIndex = beforeLayerId ? this.resolveInsertIndex({ beforeLayerId }) : undefined;
        if (targetIndex === undefined) targetIndex = collection.getLength();

        for (const instance of instances) {
            const idx = this.findLayerIndexByInstance(instance);
            if (idx === -1) continue;
            collection.removeAt(idx);
            if (idx < targetIndex) targetIndex--;
        }
        targetIndex = Math.max(0, Math.min(targetIndex, collection.getLength()));
        instances.forEach((instance, i) => collection.insertAt(targetIndex + i, instance));
    }

    removeLayer(layerId: string): void {
        // Check if this is a WarpedMapLayer
        if (this.warpedMapLayers.has(layerId)) {
            const warpedMapLayer = this.warpedMapLayers.get(layerId)!;
            // Type assertion needed due to OL type version differences
            this.map.removeLayer(warpedMapLayer as unknown as BaseLayer);

            const nativeIds = this.logicalToNative.get(layerId) || [];
            for (const id of nativeIds) {
                this.nativeLayerInstances.delete(id);
            }
            this.warpedMapLayers.delete(layerId);
            this.logicalToNative.delete(layerId);
                return;
        }

        const nativeIds = this.logicalToNative.get(layerId) || [];
        const nativeSourceIds = new Set<string>();

        for (const id of nativeIds) {
            const sourceId = this.nativeLayerToSource.get(id);
            if (sourceId) {
                nativeSourceIds.add(sourceId);
            }

            const layer = this.nativeLayerInstances.get(id);
            if (layer) {
                this.map.removeLayer(layer);
                this.nativeLayerInstances.delete(id);
            }
            this.nativeLayerToSource.delete(id);
            this.compositeSubLayerCache.delete(id);
        }

        this.logicalToNative.delete(layerId);

        for (const sourceId of nativeSourceIds) {
            let stillUsed = false;
            for (const usedSourceId of this.nativeLayerToSource.values()) {
                if (usedSourceId === sourceId) {
                    stillUsed = true;
                    break;
                }
            }
            if (!stillUsed) {
                this.geojsonSources.delete(sourceId);
                for (const view of this.geojsonViews.get(sourceId)?.values() ?? []) unByKey(view.keys);
                this.geojsonViews.delete(sourceId);
                for (const [logicalId, nativeId] of this.logicalSourceToNative.entries()) {
                    if (nativeId === sourceId) {
                        this.logicalSourceToNative.delete(logicalId);
                        break;
                    }
                }
            }
        }

    }

    getVisibleLayers(): string[] {
        return Array.from(this.logicalToNative.keys());
    }

    isLayerVisible(layerId: string): boolean {
        return this.logicalToNative.has(layerId);
    }

    setLayerVisibility(layerId: string, visible: boolean): void {
        const nativeIds = this.logicalToNative.get(layerId) ?? [];
        for (const nativeId of nativeIds) {
            const instance = this.nativeLayerInstances.get(nativeId);
            instance?.setVisible(visible);
        }
    }

    setLayerOpacity(layerId: string, opacity: number): void {
        const nativeIds = this.logicalToNative.get(layerId) ?? [];
        for (const nativeId of nativeIds) {
            if (this.rasterOpacityAuthored.has(nativeId)) {
                // Raster/image layers: multiply the slider factor against the authored
                // raster-opacity (possibly zoom-dependent) rather than replacing it outright.
                this.rasterOpacityFactor.set(nativeId, opacity);
                this.applyRasterOpacity(nativeId);
                continue;
            }
            const instance = this.nativeLayerInstances.get(nativeId);
            instance?.setOpacity(opacity);
        }
    }

    /**
     * Whether `getSourceData` would return anything — answered without writing
     * out a single feature, which is what `getSourceData` costs here.
     */
    hasSourceData(sourceId: string): boolean {
        const nativeSourceId = this.logicalSourceToNative.get(sourceId);
        if (!nativeSourceId) return false;
        return this.geojsonSources.has(nativeSourceId);
    }

    getSourceData(sourceId: string): GeoJSON.FeatureCollection | string | null {
        const nativeSourceId = this.logicalSourceToNative.get(sourceId);
        if (!nativeSourceId) return null;
        const format = new GeoJSON();
        for (const [nativeLayerId, usedSourceId] of this.nativeLayerToSource.entries()) {
            if (usedSourceId !== nativeSourceId) continue;
            const layer = this.nativeLayerInstances.get(nativeLayerId) as VectorLayer<VectorSource> | undefined;
            const source = this.featureSourceOf(nativeLayerId, layer);
            if (!source || typeof source.getFeatures !== 'function') continue;
            const features = source.getFeatures().map((feature: any) =>
                JSON.parse(format.writeFeature(feature, { dataProjection: 'EPSG:4326', featureProjection: featureProjectionOf(this.map) }))
            );
            if (features.length === 0 && typeof (source as any).getUrl === 'function') {
                const url = (source as any).getUrl();
                if (typeof url === 'string') return url;
            }
            return { type: 'FeatureCollection', features };
        }
        return null;
    }

    getLayerSourceLayers(layerId: string): string[] {
        const nativeLayerIds = this.logicalToNative.get(layerId) ?? [];
        const seen = new Set<string>();
        for (const id of nativeLayerIds) {
            const cached = this.compositeSubLayerCache.get(id);
            const sl = cached?.spec?.['source-layer'];
            if (typeof sl === 'string' && sl) seen.add(sl);
        }
        return [...seen];
    }

    /**
     * Whether a native layer draws a feature of its tiles: one of its style layers is for the
     * feature's source layer and lets it through its filter. `getFeaturesInExtent` hands out
     * everything in the tiles, drawn or not.
     */
    private drawsTileFeature(nativeLayerId: string, feature: any): boolean {
        const single = this.compositeSubLayerCache.get(nativeLayerId)?.spec;
        const styleLayers = single ? [single] : this.styleBackedLayerCache.get(nativeLayerId)?.layerConfig.layers;
        if (!styleLayers?.length) return true;
        const { geometry: _geometry, layer, ...properties } = feature.getProperties?.() ?? {};
        const subject = {
            type: 'Feature',
            id: feature.getId?.(),
            geometry: { type: feature.getType?.() ?? feature.getGeometry?.()?.getType?.() },
            properties,
        };
        const zoom = this.store.getState().zoomLevel ?? 0;
        return styleLayers.some((style) => (!style['source-layer'] || !layer || style['source-layer'] === layer)
            && matchesFilter(style.filter, subject as never, zoom));
    }

    async queryLayerFeatures(layerId: string, options?: QueryLayerFeaturesOptions): Promise<GeoJSON.FeatureCollection> {
        const nativeLayerIds = this.logicalToNative.get(layerId) ?? [];
        if (nativeLayerIds.length === 0) return { type: 'FeatureCollection', features: [] };

        const format = new GeoJSON();
        const allFeatures: GeoJSON.Feature[] = [];
        const tileRecords: TileFeatureRecord[] = [];
        // One logical layer is drawn by one native layer per sublayer, all
        // drawing the same `VectorSource`. Reading every one of them would return
        // each feature once per sublayer — a fill+outline layer answering twice,
        // invisible on the map but doubling anything built from the answer.
        // Features belong to the source, so each source contributes once.
        const seenSourceIds = new Set<string>();

        for (const nativeLayerId of nativeLayerIds) {
            const layer = this.nativeLayerInstances.get(nativeLayerId) as any;
            if (!layer) continue;
            const source = this.featureSourceOf(nativeLayerId, layer);
            if (!source) continue;

            if (typeof source.getFeatures === 'function' && !(source instanceof VectorTileSource)) {
                // Keyed by native source id, falling back to the native layer id
                // for a layer that has no source registered: unknown provenance
                // must not silently collapse two different layers into one.
                const sourceKey = this.nativeLayerToSource.get(nativeLayerId) ?? `layer:${nativeLayerId}`;
                if (seenSourceIds.has(sourceKey)) continue;
                seenSourceIds.add(sourceKey);
                const olFeatures: any[] = source.getFeatures();
                for (const f of olFeatures) {
                    try {
                        const geojson = JSON.parse(format.writeFeature(f, {
                            dataProjection: 'EPSG:4326',
                            featureProjection: featureProjectionOf(this.map)
                        }));
                        allFeatures.push(geojson);
                    } catch (_) {}
                }
                continue;
            }

            if (!(source instanceof VectorTileSource)) continue;

            // Features come from the layer, not from tiles fetched by hand: the
            // renderer knows which tiles are on screen right now and at which
            // resolution, which is the same "whatever the map has drawn" contract
            // the other engines answer with. Fetching tiles through
            // `source.getTile` instead depends on guessing the zoom the renderer
            // picked, and returns nothing when that guess is off.
            //
            // `MVT` parses into `RenderFeature`s — a stripped-down shape meant for
            // drawing — so each one is converted with `toFeature` before GeoJSON
            // serialisation.
            const view = this.map.getView();
            const mapSize = this.map.getSize() ?? [0, 0];
            const viewProjection = view.getProjection().getCode();
            // The features a vector-tile layer holds are in the *tile source's*
            // projection, not the view's: OL 10 reprojects vector tiles in the
            // canvas renderer, which clones each feature and transforms the
            // clone, leaving the stored ones as they came out of the tile. So
            // both the extent asked for and the projection the coordinates are
            // read as have to be the source's.
            //
            // Reading them as the view's is silent on a Mercator map, where the
            // two are the same, and wrong everywhere else: in EPSG:6933 a
            // Mercator y of 11.4 million metres at 71°N is past the top of the
            // projection, so Scandinavia came back clamped to 88.1° or dropped
            // altogether, and a cartogram built on it was missing Norway,
            // Iceland and Finland with nothing said.
            const sourceProjection = source.getProjection?.()?.getCode() ?? 'EPSG:3857';
            const viewExtent = view.calculateExtent(mapSize as [number, number]);
            const sameProjection = sourceProjection === viewProjection;
            // What the view covers, in the frame the features are actually in.
            const wantedExtent = sameProjection
                ? viewExtent
                : transformExtent(viewExtent, viewProjection, sourceProjection);

            // On a reprojected view, `getFeaturesInExtent` only answers for a
            // world-sized box: asked for the view's own extent it returns
            // nothing, in either frame, while the features are loaded and drawn.
            // Measured over the Netherlands at 927 m/pixel in EPSG:6933 — the
            // same tiles fetched as in Mercator, the same ground scale — the
            // view extent found 0 features and the whole world found 258.
            //
            // So the extent lookup is not asked to be precise here. The layer is
            // asked for everything it holds and the view extent is applied
            // below, against each feature's own extent, which keeps the
            // "whatever the map has drawn" contract without depending on how OL
            // indexes tiles for a projection the source was not published in.
            const queryExtent = sameProjection ? viewExtent : WORLD_EXTENT;

            let tileFeatures: any[];
            try {
                tileFeatures = (layer.getFeaturesInExtent?.(queryExtent) as any[]) ?? [];
            } catch (_) {
                tileFeatures = [];
            }

            if (!sameProjection) {
                tileFeatures = tileFeatures.filter((f) => {
                    const featureExtent = f.getExtent?.() ?? f.getGeometry?.()?.getExtent?.();
                    return featureExtent ? intersects(featureExtent, wantedExtent) : true;
                });
            }

            for (const f of tileFeatures) {
                if (options?.sourceLayer) {
                    const sl = f.get?.('layer') ?? (f as any)['sourceLayer'];
                    if (sl && sl !== options.sourceLayer) continue;
                }
                if (!this.drawsTileFeature(nativeLayerId, f)) continue;
                try {
                    const olFeature = typeof f.getFlatCoordinates === 'function'
                        ? toFeature(f as RenderFeature)
                        : f;
                    const geojson = JSON.parse(format.writeFeature(olFeature, {
                        dataProjection: 'EPSG:4326',
                        featureProjection: sourceProjection,
                    }));
                    // Deduplication (world copies) and border merging are shared
                    // with the other engines; the renderer does not hand out the
                    // tile a feature came from, so those records carry no `tile`
                    // and are matched on identity plus geometry alone.
                    tileRecords.push({
                        feature: geojson,
                        sourceLayer: f.get?.('layer') ?? (f as any)['sourceLayer'],
                        id: f.getId?.(),
                    });
                } catch (_) {}
            }
        }

        if (tileRecords.length) {
            allFeatures.push(...assembleTileFeatures(tileRecords).features);
        }

        return { type: 'FeatureCollection', features: allFeatures };
    }

    setSourceData(sourceId: string, data: GeoJSON.FeatureCollection): boolean {
        const nativeSourceId = this.logicalSourceToNative.get(sourceId);
        if (!nativeSourceId) return false;
        let updated = false;
        // Sublayers share their source: each is written once.
        const written = new Set<unknown>();
        for (const [nativeLayerId, usedSourceId] of this.nativeLayerToSource.entries()) {
            if (usedSourceId !== nativeSourceId) continue;
            const layer = this.nativeLayerInstances.get(nativeLayerId) as VectorLayer<VectorSource> | undefined;
            const source = this.featureSourceOf(nativeLayerId, layer);
            if (!source || typeof source.clear !== 'function' || written.has(source)) continue;
            written.add(source);
            source.clear();
            source.addFeatures(new GeoJSON().readFeatures(data, {
                dataProjection: 'EPSG:4326',
                featureProjection: featureProjectionOf(this.map)
            }));
            updated = true;
        }
        return updated;
    }

    registerInlineLayer(logicalId: string, nativeInstance: BaseLayer, _insertOptions?: LayerInsertOptions): void {
        const nativeId = `${logicalId}-inline`;
        this.nativeLayerInstances.set(nativeId, nativeInstance);
        this.logicalToNative.set(logicalId, [nativeId]);
    }

    unregisterInlineLayer(logicalId: string): void {
        const nativeIds = this.logicalToNative.get(logicalId) ?? [];
        for (const id of nativeIds) this.nativeLayerInstances.delete(id);
        this.logicalToNative.delete(logicalId);
    }

    getVisibleWMSLayers(): Array<{ layerId: string; layerTitle?: string; sourceConfig: WMSSourceConfig }> {
        // OL WMS layers are created via createWMSLayer; source config is not separately tracked here.
        return [];
    }

}
