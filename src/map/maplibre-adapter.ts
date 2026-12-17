// src/map/maplibre-adapter.ts

import { IMap, IMapCore, ISource, IToolService, ISubMapFactory, LayerInsertOptions, type PrintFrame, type TerrainSourceKind, type SourceFeatureQueryOptions, type SourceFeatureSample } from './IMapInterfaces';
import { renderMapLibrePrintMap } from './maplibre-services/print-map';
import * as _ml from 'maplibre-gl';
import { Protocol as PmtilesProtocol } from 'pmtiles';
import { reprojectProtocol } from './reproject/maplibre-protocol';
import { cogColormapProtocol, isCogColormapRequest } from './cog/maplibre-colormap';
import { isWebMercator } from './cog/cog-crs';
import { archiveProtocolOf, cogColormap } from './archive-urls';

import { BaseAdapter } from './base-adapter';
import { MapCoreService } from './maplibre-services/MapCoreService';
import { MapServiceTemplate } from './maplibre-services/MapServiceTemplate';
import { MapFactoryService } from './maplibre-services/MapFactoryService';
import { MapLayerService } from './maplibre-services/MapLayerService';
import { MapQueryService } from './maplibre-services/MapQueryService';
import { MapMarkerService } from './maplibre-services/MapMarkerService';
import { DeferredLogicalLayerExecutor } from './logical-layer-executor';
import { DeferredQueryService } from './deferred-query-service';
import type { IQueryService } from './IQueryService';

/** Style layer that paints the map surface itself when a background colour is configured. */
const BACKGROUND_LAYER_ID = 'webmapx-background-color';

// `pmtiles://<url>` vector sources: tiles are read straight from a single
// .pmtiles archive with HTTP range requests, so any static host serves them.
// The protocol is global to maplibre-gl, so every map (main, sub, print) has it.
_ml.addProtocol('pmtiles', new PmtilesProtocol({ metadata: true }).tile);
// `cog://<url>` raster sources, maplibre-cog-protocol's convention (`#color:` and
// `#dem` in the fragment), and webmapx's own `#colormap:`. Imported on first use: geotiff is not small.
_ml.addProtocol('cog', async (params) => {
    if (isCogColormapRequest(params.url)) return cogColormapProtocol(params) as any;
    const { cogProtocol } = await import('@geomatico/maplibre-cog-protocol');
    return cogProtocol(params);
});

// `reproject://` raster sources in another CRS, warped in a worker. The protocol
// module itself is small (url and TileMatrixSet reading): OpenLayers' reprojection
// code lives in the worker, which is created on the first tile.
_ml.addProtocol('reproject', (params, abortController) => reprojectProtocol(params, abortController) as any);

/**
 * The concrete Map implementation for MapLibre.
 * Implements the unified IMap interface by delegating to specialized services.
 */
const VECTOR_CAPABLE_SOURCE_TYPES: ReadonlySet<string> = new Set(['raster', 'geojson', 'vector', 'raster-dem']);
const PMTILES_PROTOCOL: ReadonlySet<string> = new Set(['pmtiles', 'cog', 'portolan', 'reproject']);

export class MapLibreAdapter extends BaseAdapter implements IMap {
    public readonly engineId = 'maplibre';
    public readonly engineVersion: string = typeof (_ml as any).getVersion === 'function'
        ? (_ml as any).getVersion()
        : ((_ml as any).version ?? '');
    private readonly core: IMapCore;
    public readonly toolService: IToolService;
    public readonly queryService: IQueryService;
    public readonly mapFactory: ISubMapFactory;
    private readonly logicalLayerExecutor: DeferredLogicalLayerExecutor;
    private readonly queryExecutor: DeferredQueryService;
    private markerService: MapMarkerService | null = null;
    private layerService: MapLayerService | null = null;
    /** Composite (style-layer) source registrations that arrived before `layerService`
     *  was bound — flushed once it is, so they still go through native-format conversion
     *  instead of falling through to the un-normalized `core.addSource` path below. */
    private pendingCompositeSources: Array<{ id: string; config: unknown }> = [];

    constructor() {
        super();
        this.core = new MapCoreService(this.store, this.events);
        this.toolService = new MapServiceTemplate({});
        this.logicalLayerExecutor = new DeferredLogicalLayerExecutor();
        this.queryExecutor = new DeferredQueryService(this.store);
        this.queryService = this.queryExecutor;
        this.mapFactory = new MapFactoryService();
        // Wait for mapInstance to be ready, then initialize layerService
        (this.core as any).onMapReady?.((map: any) => {
            const bindLogicalLayers = () => {
                const layerService = new MapLayerService(map, this.store);
                this.layerService = layerService;

                // Sources first, and *before* binding the executor: binding
                // flushes every layer add that was queued while unbound, and a
                // sublayer whose source is not registered yet is refused
                // outright (`addLayer` returns false). That is how a composite
                // layer requested during startup lost its first sublayer —
                // world-countries came up with its outlines and no fill, and
                // nothing said so.
                for (const { id, config } of this.pendingCompositeSources) {
                    layerService.registerCompositeSource(id, config as any);
                }
                this.pendingCompositeSources = [];

                this.logicalLayerExecutor.bind(layerService);
                this.queryExecutor.bind(new MapQueryService(map, layerService, this.store));
                this.markerService = new MapMarkerService(map);
            };

            if (typeof map?.once === 'function') {
                map.once('load', bindLogicalLayers);
                return;
            }

            // Fallback for unexpected map object shapes.
            bindLogicalLayers();
        });
    }

    // ===== Delegation Methods =====

    protected override engineSetTerrainEnabled(enabled: boolean, terrainSource?: unknown): boolean {
        // Resolve logical source id → native source id so core uses the same
        // source that MapLayerService already registered for the hillshade layer.
        const logicalId = (terrainSource as any)?.id as string | undefined;
        const nativeSourceId = logicalId ? this.layerService?.getNativeSourceId(logicalId) : undefined;
        return (this.core as MapCoreService).setTerrainEnabled(enabled, terrainSource, nativeSourceId);
    }

    isTerrainEnabled(): boolean | null {
        return this.core.isTerrainEnabled();
    }

    protected override engineSetProjection(projection: string | { name: string; center?: [number, number]; parallels?: [number, number] }): boolean {
        return this.core.setProjection(projection);
    }

    getProjection(): { name: string; center?: [number, number]; parallels?: [number, number] } | null {
        return this.core.getProjection();
    }

    getSourceData(sourceId: string): GeoJSON.FeatureCollection | string | null {
        const direct = this.core.getSourceData(sourceId);
        if (direct !== null) return direct;
        // Sources added via style layers are registered under a native ID — translate and retry.
        const nativeId = this.layerService?.getNativeSourceId(sourceId);
        if (nativeId && nativeId !== sourceId) {
            const byNative = this.core.getSourceData(nativeId);
            if (byNative !== null) return byNative;
        }
        return this.logicalLayerExecutor.getSourceData(sourceId);
    }

    getSourceConfig(sourceId: string): Record<string, unknown> | null {
        return this.layerService?.getSourceConfig(sourceId) ?? super.getSourceConfig(sourceId);
    }

    /**
     * MapLibre repoints a raster/vector tile source in place (`setTiles`), which
     * refetches the tiles and leaves every layer drawing it untouched — no
     * remove/re-add, so nothing about the layer's place in the stack changes.
     */
    protected engineSetSourceTiles(sourceId: string, tiles: string[]): boolean {
        return this.layerService?.setSourceTiles(sourceId, tiles) ?? false;
    }

    protected override engineSetSourceParams(sourceId: string, params: Record<string, string | null>): boolean {
        return this.layerService?.setSourceParams(sourceId, params) ?? false;
    }

    override getSourceTiles(sourceId: string): string[] | null {
        return this.layerService?.getSourceTiles(sourceId) ?? null;
    }

    getSource(sourceId: string): ISource | undefined {
        const direct = this.core.getSource(sourceId);
        if (direct) return direct;
        // Sources added via style layers are registered under a native ID — translate and retry.
        const nativeId = this.layerService?.getNativeSourceId(sourceId);
        if (nativeId && nativeId !== sourceId) {
            const byNative = this.core.getSource(nativeId);
            if (byNative) return byNative;
        }
        return super.getSource(sourceId);
    }

    /**
     * MapLibre names a source in its `dataloading` event by the *native* id it
     * was added under, not the logical one the rest of webmapx uses, so
     * suppressing only the logical id silences nothing.
     */
    override suppressBusySignalForSource(sourceId: string): void {
        for (const id of this.busySignalIds(sourceId)) this.core.suppressBusySignalForSource(id);
    }

    override unsuppressBusySignalForSource(sourceId: string): void {
        for (const id of this.busySignalIds(sourceId)) this.core.unsuppressBusySignalForSource(id);
    }

    private busySignalIds(sourceId: string): string[] {
        const nativeId = this.layerService?.getNativeSourceId(sourceId);
        return nativeId && nativeId !== sourceId ? [sourceId, nativeId] : [sourceId];
    }

    querySourceFeatures(sourceId: string, options?: SourceFeatureQueryOptions): SourceFeatureSample | null {
        return this.logicalLayerExecutor.querySourceFeatures(sourceId, options);
    }

    protected override readonly _decomposeComposite = true;

    protected async engineAddLayer(layer: any, options?: LayerInsertOptions): Promise<boolean> {
        const success = await this.logicalLayerExecutor.addLayer(layer, options);
        if (success) return true;
        // Composite sublayers (tagged with logicalLayerId) must not fall through to
        // core.addLayer — they have no inline source def and would fail there.
        if ((layer as any)?.metadata?.logicalLayerId) return false;
        return this.core.addLayer(layer, options);
    }

    protected engineRegisterCompositeSource(id: string, config: unknown): void {
        if (this.layerService) {
            // Route through MapLayerService so SourceConfig is converted to native MapLibre format
            // and the logical→native id mapping is recorded for sublayer lookup.
            this.layerService.registerCompositeSource(id, config as any);
        } else {
            // layerService isn't bound yet (map hasn't fired 'load'). `config` here is still
            // the un-normalized webmapx SourceConfig (e.g. `url: string[]` for xyz), which
            // native MapLibre addSource rejects — queue it and let bindLogicalLayers flush
            // it through MapLayerService once bound, instead of adding it raw.
            this.pendingCompositeSources.push({ id, config });
        }
    }

    protected getCore(): IMapCore {
        return this.core;
    }

    protected getLogicalLayerExecutor(): DeferredLogicalLayerExecutor {
        return this.logicalLayerExecutor;
    }

    protected getMarkerService(): MapMarkerService | null {
        return this.markerService;
    }


    /**
     * Two surfaces, two mechanisms, because MapLibre paints them separately.
     *
     * The *map* — the globe's sphere, or the plane in mercator — is painted by
     * a `background` style layer, kept beneath everything else. The *space*
     * around a globe is not drawn by any layer: it is whatever the canvas was
     * cleared to, so the colour goes on the container and the canvas is asked
     * for an alpha channel at construction (see MapCoreService) to let it
     * through. Without the alpha the canvas clears to opaque black and no
     * container colour can ever show.
     *
     * Reapplied on `styledata` because switching basemap replaces the style,
     * and with it the background layer.
     */
    protected engineSetBackgroundColor(color: string | null): boolean {
        // The core owns the canvas background and the sky, both of which it
        // rewrites whenever the projection changes.
        (this.core as any).setBackgroundColor?.(color);

        (this.core as any).onMapReady?.((map: any) => {
            const container = map?.getContainer?.();
            if (container) container.style.backgroundColor = color ?? '';

            const apply = () => {
                if (typeof map.getStyle !== 'function' || !map.getStyle()) return;
                const existing = map.getLayer?.(BACKGROUND_LAYER_ID);
                if (!color) {
                    if (existing) map.removeLayer(BACKGROUND_LAYER_ID);
                    return;
                }
                if (existing) {
                    map.setPaintProperty(BACKGROUND_LAYER_ID, 'background-color', color);
                    return;
                }
                const firstLayerId = map.getStyle().layers?.[0]?.id;
                map.addLayer(
                    { id: BACKGROUND_LAYER_ID, type: 'background', paint: { 'background-color': color } },
                    firstLayerId,
                );
            };

            apply();
            if (!this.backgroundListenerAttached) {
                this.backgroundListenerAttached = true;
                map.on('styledata', apply);
            }
        });
        return true;
    }

    private backgroundListenerAttached = false;

    getTerrainSourceKind(): TerrainSourceKind {
        return 'raster-dem';
    }

    /** Two renderings of one projection family: flat, or on a sphere. */
    getViewProjections(): readonly string[] {
        return ['mercator', 'globe'];
    }

    renderPrintMap(container: HTMLElement, frame: PrintFrame): Promise<() => void> {
        return new Promise((resolve, reject) => {
            const core = this.core as { onMapReady?: (callback: (map: _ml.Map) => void) => void };
            if (typeof core.onMapReady !== 'function') {
                reject(new Error('MapLibre map not initialised.'));
                return;
            }
            core.onMapReady((map) => {
                renderMapLibrePrintMap(map, container, frame).then(resolve, reject);
            });
        });
    }

    /** Vector tiles and DEMs as well as the raster/GeoJSON floor. */
    protected drawableSourceTypes(): ReadonlySet<string> {
        return VECTOR_CAPABLE_SOURCE_TYPES;
    }

    /** `pmtiles://`, `cog://` and `reproject://`, registered with MapLibre at the top of this module. */
    protected tileProtocols(): ReadonlySet<string> {
        return PMTILES_PROTOCOL;
    }

    /** MapLibre draws Web Mercator tiles only; a COG in another CRS is reprojected for it when it has a colour table. */
    override canDrawSource(source: { type: string; url?: unknown; tiles?: unknown; crs?: unknown }): boolean {
        if (!super.canDrawSource(source)) return false;
        const url = Array.isArray(source.url) ? source.url[0] : source.url;
        return archiveProtocolOf(url) !== 'cog' || typeof source.crs !== 'string' || isWebMercator(source.crs) || cogColormap(url) !== null;
    }

}
