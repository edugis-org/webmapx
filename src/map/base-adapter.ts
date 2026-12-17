// src/map/base-adapter.ts
//
// Abstract base for all engine adapters. Centralises generic bookkeeping so
// engine-specific code stays engine-only.
//
// Contract for engine implementors:
//   - Implement engineAddLayer  / engineRemoveLayer for the actual engine work.
//   - Do NOT call registerMapLayer / unregisterMapLayer inside engine services —
//     that is handled here, after the engine confirms success.
//   - removeSource that cascades to layer removal must call engineRemoveLayer (or
//     directly unregisterMapLayer) for each implicitly removed layer. This is a
//     known remaining exception because only the engine knows the source→layer
//     mapping at removal time.

import { isKnownCrs, isWebMercator } from './cog/cog-crs';
import { MapStateStore } from '../store/map-state-store';
import { registerMapLayer, unregisterMapLayer, reorderMapLayers } from './map-layer-registry';
import type { TerrainSourceKind,
    IMapCore, ISource, LayerInsertOptions, LayerRemovalSnapshot, MarkerOptions,
    LayerFeatureCount, NavigationCapabilities, QueryLayerFeaturesOptions, ViewportChangeOptions,
} from './IMapInterfaces';
import type { CompositeStyleLayerConfig, MapStyle } from '../config/types';
import type { LngLat, Pixel } from '../store/map-events';
import type { MapProjectionState, MapTimeState } from '../store/IMapState';
import { MapEventBus } from '../store/map-events';
import type { DeferredLogicalLayerExecutor } from './logical-layer-executor';
import { ensureApiKeysLoaded, substituteApiKeysDeep } from '../config/apikeys';
import { substituteTimeTokensDeep } from '../config/time-tokens';
import {
    applyMapState,
    collectComputedSources,
    collectRefreshableSources,
    followsMapClock,
    isInternalFuncUrl,
    resolveInternalFuncUrl,
    resolveInternalSources,
    usesPlaceholder,
    MAP_STATE_PLACEHOLDERS,
} from '../utils/internal-sources';
import { onComputedDataReady } from '../utils/computed-source-ready';
import { withDefaultPaint } from './default-paint';
import { isLive, isSameClock, timeOf } from '../utils/map-clock';
import { InternalSourceRefresher } from './internal-source-refresh';
import { normalizeCompositeLayer, findNormalizedSource } from './composite-layer-utils';

/** Marks a sublayer added by a tool rather than by the layer's author. */
export const EXTRA_SUBLAYER_SUFFIX = '--extra';

/** Options accepted by every adapter's `initialize` (mirrors IMap.initialize). */
export interface MapInitOptions {
    center?: [number, number];
    zoom?: number;
    minZoom?: number;
    maxZoom?: number;
    minPitch?: number;
    maxPitch?: number;
    /** Restricts panning/zoom-out to [west, south, east, north] (lon/lat). */
    maxBounds?: [number, number, number, number];
    styleUrl?: string;
    style?: MapStyle;
    /** CSS colour painted behind everything the map draws. */
    backgroundColor?: string;
    /**
     * The projection to draw in, resolved by `resolveInitOptions` from permalink,
     * session or config. Engines differ in what they can honour: OpenLayers draws
     * in any projection from `view-projections.ts`, MapLibre in mercator/globe/
     * vertical-perspective, Leaflet only in Web Mercator, and Cesium is a globe.
     * An engine that cannot honour it says so once and draws its default.
     */
    projection?: string;
}

interface MarkerService {
    add(id: string, lngLat: LngLat, options?: MarkerOptions): void;
    move(id: string, lngLat: LngLat): void;
    remove(id: string): void;
}

/**
 * The query a request url carries, upper-cased.
 *
 * Only so a source repointed by url reports the same thing as one repointed by
 * parameter: everything downstream then reads one shape.
 */
function requestParamsOf(url: string | undefined): Record<string, string> {
    if (!url) return {};
    const params: Record<string, string> = {};
    const query = url.indexOf('?');
    if (query === -1) return params;
    for (const pair of url.slice(query + 1).split('&')) {
        const eq = pair.indexOf('=');
        if (eq === -1) continue;
        try {
            params[pair.slice(0, eq).toUpperCase()] = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
        } catch (_) {
            params[pair.slice(0, eq).toUpperCase()] = pair.slice(eq + 1);
        }
    }
    return params;
}

const BASE_DRAWABLE_SOURCE_TYPES: ReadonlySet<string> = new Set(['raster', 'geojson']);
/**
 * Tile protocols an engine has to register before a url can use them: archives
 * read by range request, and `reproject://` tiles in another CRS.
 */
const TILE_PROTOCOLS: ReadonlySet<string> = new Set(['pmtiles', 'cog', 'portolan', 'reproject']);
const NO_TILE_PROTOCOLS: ReadonlySet<string> = new Set();
const MERCATOR_ONLY: readonly string[] = ['mercator'];

export abstract class BaseAdapter {
    public readonly store: MapStateStore;
    public readonly events: MapEventBus;

    /**
     * When true, composite (`type: 'style'`) layers are decomposed here in generic
     * code: sources registered individually, each sublayer passed to engineAddLayer
     * tagged with `metadata.logicalLayerId`. The engine sees only simple single layers.
     * Override in engine adapters that support this model (MapLibre first).
     */
    // Overridden in MapLibreAdapter (and future engines) to enable generic composite decomposition.
    protected readonly _decomposeComposite: boolean = false;
    private sourceAttributions = new Map<string, string>();
    private sourceConfigs = new Map<string, Record<string, unknown>>();
    private layerConfigStore = new Map<string, { config: unknown; options?: LayerInsertOptions }>();
    /**
     * Keeps computed sources current while their layer is on the map. Created
     * on first use and asked to stop in `removeLayer`, so a refresher can never
     * outlive the layer that wanted it.
     */
    private refresher: InternalSourceRefresher | null = null;
    /**
     * Every computed source on this map, by source id.
     *
     * A configuration usually declares its sources next to its layers rather
     * than inside them, so by the time a layer arrives it names a source it does
     * not carry — this is where that name is turned back into the url behind it.
     *
     * Holds *all* of them, not only the `?refresh=auto` ones: a source that
     * never refreshes itself still has to be recomputed when the map's clock
     * moves to another moment.
     */
    private computedSources = new Map<string, string>();
    /** What the clock said last time, so an unrelated store update costs nothing. */
    private lastSeenMapTime: MapTimeState | undefined;
    /** Likewise for the last click, which some computed sources follow. */
    private lastSeenClick: [number, number] | null | undefined;
    private lastSeenDeepTimeMa: number | null | undefined;

    /**
     * The moment this map's computed layers are drawn for.
     *
     * Read from the store on every use rather than cached: a time slider moves
     * it, and a cached clock would keep serving the moment a layer happened to
     * be added at.
     */
    protected clockNow(): Date {
        return timeOf(this.store.getState().mapTime);
    }

    /**
     * Reacts to the map's clock being moved.
     *
     * Two things follow from a clock change, and they are separate: pinned time
     * silences the refresh loop entirely (`?refresh=auto` is a wall-clock idea,
     * and a frozen map has no wall clock), and every computed source is redrawn
     * once for the new moment — including the ones that never refresh on their
     * own, which is the whole reason a slider can move a `sun-path` layer.
     *
     * Any store update runs this, so unchanged clocks are filtered out here
     * rather than at every dispatch site — and "unchanged" has to include two
     * live clocks. Treating live as always-changed redrew every computed source
     * on every dispatch, which MapLibre absorbs because its `setData` is cheap
     * and silent, but which locks Cesium up completely: rebuilding a
     * `GeoJsonDataSource` touches the store, that dispatch lands back here, and
     * the two feed each other until the tab stops responding. A change of mode
     * in either direction still counts as a change, so going live still
     * restarts the refresh loop and redraws.
     */
    private onMapTimeChanged(next: MapTimeState | undefined): void {
        const previous = this.lastSeenMapTime;
        if (previous !== undefined && isSameClock(previous, next)) return;
        this.lastSeenMapTime = next;
        this.refresher?.setLive(isLive(next));
        // Both directions redraw. Going live is not "the loop will handle it":
        // the loop only touches `?refresh=auto` sources, so a sun-path layer
        // would otherwise sit at the moment the slider was let go of while the
        // map claims to be showing now.
        this.redrawComputedSources();
    }

    /**
     * Keeps a computed source out of the busy spinner, for as long as it exists.
     *
     * Nothing is fetched for one of these: the data is worked out locally in a
     * millisecond, so the "loading" the engine reports is not a wait anyone is
     * having. Reporting it anyway turns the spinner on with every redraw — and
     * since the engine only turns it off when the map goes idle, a source
     * redrawn every frame (an animation) or several times a second (a live
     * day/night layer) leaves the spinner on and apparently stuck.
     *
     * The refresher silenced the sources it drives for exactly this reason;
     * this widens it to every computed source, because a time slider redraws
     * the ones that never refresh themselves too.
     */
    private silenceComputedSource(sourceId: string): void {
        try {
            this.suppressBusySignalForSource(sourceId);
        } catch {
            // No core yet (a layer added before the engine is up). The redraw
            // path asserts it again, so nothing is lost.
        }
    }

    /**
     * Redraws the computed sources that follow the map's own state.
     *
     * Only those: a click is not a clock, and a source that does not mention
     * `{click}` has no reason to be recomputed because someone tapped the map.
     */
    private onClickedCoordinateChanged(click: [number, number] | null): void {
        const previous = this.lastSeenClick;
        if (previous?.[0] === click?.[0] && previous?.[1] === click?.[1]) return;
        this.lastSeenClick = click;
        this.redrawSourcesUsing(MAP_STATE_PLACEHOLDERS.click);
    }

    /**
     * Redraws the computed sources that follow the map's geological clock.
     *
     * Its own subscription rather than a branch of the one above, because the
     * two clocks are unrelated: a plate-tectonics slider must not redraw the
     * day/night layer, and a click must not move the continents.
     */
    private onDeepTimeChanged(ma: number | null): void {
        if (this.lastSeenDeepTimeMa === ma) return;
        this.lastSeenDeepTimeMa = ma;
        this.redrawSourcesUsing(MAP_STATE_PLACEHOLDERS.ma);
    }

    /**
     * Redraws every computed source whose url names one particular piece of map
     * state.
     *
     * Only those: a source that does not mention the placeholder has no reason
     * to be recomputed because the value behind it moved.
     */
    private redrawSourcesUsing(token: string): void {
        const now = this.clockNow();
        for (const [sourceId, url] of this.computedSources) {
            if (!usesPlaceholder(url, token)) continue;
            const source = this.getSource(sourceId);
            if (!source?.setData) continue;
            this.silenceComputedSource(sourceId);
            source.setData(resolveInternalFuncUrl(this.withMapState(url), now));
        }
    }

    /** Draws every computed source again for the moment the map now stands at. */
    private redrawComputedSources(): void {
        const now = this.clockNow();
        for (const [sourceId, url] of this.computedSources) {
            // A url naming its own moment is not ours to move.
            if (!followsMapClock(url)) continue;
            const source = this.getSource(sourceId);
            if (!source?.setData) continue;
            // Asserted again here rather than trusted: the refresher hands the
            // spinner back for the sources it was driving when its layer goes,
            // which would otherwise un-silence a source this still redraws.
            this.silenceComputedSource(sourceId);
            source.setData(resolveInternalFuncUrl(this.withMapState(url), now));
        }
    }

    /**
     * Resolves a newly added layer's computed sources once more, now that the
     * engine actually has them.
     *
     * Most computed sources are worked out in a millisecond, but not all: one
     * that stands in front of a few megabytes of data has to answer the first
     * call with an empty collection and fetch in the background. It then asks
     * for a redraw when the data lands — and if that happens *during* the add,
     * the redraw looks for a source the engine has not created yet, finds
     * nothing, and there is no second chance. The layer stays empty until
     * something else moves, which is why switching it off and on again appeared
     * to fix it.
     *
     * Re-resolving here removes the race rather than narrowing it: by this point
     * the source exists, so whatever the generator can answer now is drawn, no
     * matter which of the two finished first. A generator that was ready all
     * along simply produces the same data twice, which costs a millisecond.
     */
    private settleComputedSources(entries: Array<{ sourceId: string; url: string }>): void {
        if (entries.length === 0) return;
        const now = this.clockNow();
        for (const entry of entries) {
            const source = this.getSource(entry.sourceId);
            if (!source?.setData) continue;
            this.silenceComputedSource(entry.sourceId);
            source.setData(resolveInternalFuncUrl(this.withMapState(entry.url), now));
        }
    }

    /** A computed url with its map-state placeholders filled in. */
    private withMapState(url: string): string {
        const state = this.store.getState();
        return applyMapState(url, { click: state.lastClickedCoordinates, ma: state.deepTimeMa });
    }

    constructor() {
        this.store = new MapStateStore();
        this.events = new MapEventBus();
        this.events.on('view-change-end', (e) => {
            this.store.dispatch({ mapBearing: e.bearing, mapPitch: e.pitch }, 'MAP');
        });
        // Seed store.mapProjection once the map is up. Before `mapLoaded` the engine has
        // not applied the configured projection yet, so reading earlier gives a stale
        // default; at this point getProjection() is definitive (object, or null when the
        // engine has no runtime projection support).
        const unsubscribe = this.store.subscribe((state) => {
            if (!state.mapLoaded || state.mapProjection !== undefined) return;
            unsubscribe();
            this.store.dispatch({ mapProjection: this.getProjection() }, 'MAP');
        });
        this.store.subscribe((state) => this.onMapTimeChanged(state.mapTime));
        this.store.subscribe((state) => this.onClickedCoordinateChanged(state.lastClickedCoordinates));
        this.store.subscribe((state) => this.onDeepTimeChanged(state.deepTimeMa));
        // A computed source can stand in front of data that has to be fetched.
        // Its first resolve necessarily draws nothing, so the map asks again
        // once the data has arrived — otherwise a layer that came from a
        // configuration, with no tool driving it, would stay empty until
        // something else happened to move.
        onComputedDataReady(() => this.redrawComputedSources());
    }

    /** Records the `attribution` from a source config (style-spec field) for later lookup. */
    private trackSourceAttribution(id: string, config: any): void {
        if (config && typeof config.attribution === 'string' && config.attribution.length > 0) {
            this.sourceAttributions.set(id, config.attribution);
        } else {
            this.sourceAttributions.delete(id);
        }
    }

    getSourceAttribution(id: string): string | undefined {
        return this.sourceAttributions.get(id);
    }

    getSourceConfig(sourceId: string): Record<string, unknown> | null {
        return this.sourceConfigs.get(sourceId) ?? null;
    }

    /**
     * Unsupported by default: an engine that cannot repoint a live source must
     * say so, so the UI can hide the option instead of appearing to apply it.
     * Engines that can override `engineSetSourceTiles`; the tracked config is
     * updated here only when the engine reports the change applied.
     */
    setSourceTiles(sourceId: string, tiles: string[]): boolean {
        if (!this.engineSetSourceTiles(sourceId, tiles)) return false;
        const config = this.sourceConfigs.get(sourceId);
        if (config) {
            this.sourceConfigs.set(sourceId, { ...config, tiles, ...(config.url ? { url: tiles } : {}) });
        }
        // What the urls ask for, so a reader does not have to take them apart.
        this.notifySourceChanged(sourceId, requestParamsOf(tiles[0]));
        return true;
    }

    /**
     * Changes request parameters on a live source.
     *
     * The public entry, so the store notification happens once and in one
     * place; engines implement `engineSetSourceParams`.
     */
    setSourceParams(sourceId: string, params: Record<string, string | null>): boolean {
        if (!this.engineSetSourceParams(sourceId, params)) return false;
        this.notifySourceChanged(sourceId, params);
        return true;
    }

    protected engineSetSourceParams(_sourceId: string, _params: Record<string, string | null>): boolean {
        return false;
    }

    /**
     * Tells the store that a source is now asking for something different, and
     * what it asked for.
     *
     * The request itself travels, rather than a hint to go and read it: an
     * engine does not necessarily report a change the instant it accepts one —
     * MapLibre reports a new `STYLES` about a second after `setTiles` returns —
     * so anything that reacted by reading the engine back saw the *previous*
     * request. That is exactly one step behind, which is how a legend came to
     * show the style chosen before last.
     */
    protected notifySourceChanged(sourceId: string, params?: Record<string, string | null>): void {
        const current = this.store.getState().mapLayers ?? {};
        let changed = false;
        const next = { ...current };
        for (const [layerId, entry] of Object.entries(current)) {
            const record = entry as unknown as Record<string, unknown>;
            if (record?.sourceId !== sourceId) continue;
            const merged: Record<string, string> = {
                ...(record.sourceParams && typeof record.sourceParams === 'object'
                    ? record.sourceParams as Record<string, string>
                    : {}),
            };
            for (const [name, value] of Object.entries(params ?? {})) {
                const key = name.toUpperCase();
                if (value === null) delete merged[key];
                else merged[key] = value;
            }
            next[layerId] = {
                ...record,
                sourceParams: merged,
                sourceRevision: Number(record.sourceRevision ?? 0) + 1,
            } as typeof entry;
            changed = true;
        }
        if (changed) this.store.dispatch({ mapLayers: next }, 'UI');
    }

    protected engineSetSourceTiles(_sourceId: string, _tiles: string[]): boolean {
        return false;
    }

    /** Engines that can repoint a source can also say where it currently points. */
    getSourceTiles(_sourceId: string): string[] | null {
        return null;
    }

    addSource(id: string, config: any): void {
        // `internalFuncUrl` is left behind by whichever step resolved the data.
        const url = config?.internalFuncUrl ?? config?.data ?? config?.url;
        if (isInternalFuncUrl(url)) {
            this.computedSources.set(id, url);
            this.silenceComputedSource(id);
        }
        config = resolveInternalSources(config, this.clockNow(), (url) => this.withMapState(url));
        this.trackSourceAttribution(id, config);
        if (config && typeof config === 'object') {
            this.sourceConfigs.set(id, config as Record<string, unknown>);
        }
        this.engineAddSource(id, config);
    }

    hasLayer(layerId: string): boolean {
        return (this.store.getState().mapLayers ?? {})[layerId] !== undefined;
    }

    /** Config-authored `metadata.transparency` (0-100, matches the slider) applied once at add time. */
    private applyConfigTransparency(layerId: string, layer: any): void {
        const transparency = layer?.metadata?.transparency;
        if (typeof transparency === 'number' && transparency > 0) {
            this.setLayerOpacity(layerId, (100 - transparency) / 100);
        }
    }

    // ── Generic layer lifecycle ───────────────────────────────────────────────

    async addLayer(layer: any, options?: LayerInsertOptions): Promise<boolean> {
        await ensureApiKeysLoaded();
        layer = substituteApiKeysDeep(layer);
        layer = substituteTimeTokensDeep(layer, this.clockNow());
        // Which sources asked to keep themselves current has to be read *before*
        // the urls are replaced by the data they stand for: afterwards nothing
        // says the source was computed at all.
        const ownLayerId = layer?.id ?? layer?.metadata?.mapLayerId ?? '';
        const refreshable = collectRefreshableSources(layer, ownLayerId);
        // Every computed source the layer carries is remembered, refreshing or
        // not, so a clock change can recompute the lot.
        const computed = collectComputedSources(layer, ownLayerId);
        for (const entry of computed) {
            this.computedSources.set(entry.sourceId, entry.url);
            this.silenceComputedSource(entry.sourceId);
        }
        // A source may be computed rather than fetched (`internalfunc://`).
        // Resolved here, in generic code, so no engine ever sees the protocol.
        layer = resolveInternalSources(layer, this.clockNow(), (url) => this.withMapState(url));
        // A layer with no paint of its own gets webmapx's, so that every engine
        // and the legend draw the same colour rather than each falling back to
        // its own idea of one — see default-paint.ts.
        layer = withDefaultPaint(layer);

        // Composite (type: 'style') with populated sources/layers — decompose generically
        // when the engine supports it (decomposeComposite = true).
        if (
            this._decomposeComposite &&
            layer?.type === 'style' &&
            Array.isArray(layer.layers) && layer.layers.length > 0 &&
            layer.sources && typeof layer.sources === 'object'
        ) {
            const composite = await this.addDecomposedComposite(layer as CompositeStyleLayerConfig, options);
            if (composite) {
                this.settleComputedSources(computed);
                this.startRefreshing(layer.id, refreshable);
            }
            return composite;
        }

        this.trackInlineSources(layer);
        const added = await this.engineAddLayer(layer, options);
        if (added) {
            this.settleComputedSources(computed);
            registerMapLayer(this.store, layer);
            const layerId = layer?.id ?? layer?.metadata?.mapLayerId;
            if (typeof layerId === 'string') {
                this.syncMapLayerOrder(layerId, options);
                this.layerConfigStore.set(layerId, { config: layer, options });
                this.applyConfigTransparency(layerId, layer);
                const activeLayers = Object.keys(this.store.getState().mapLayers ?? {});
                this.events.emit({ type: 'layer-add', layerId, activeLayers });
                this.startRefreshing(layerId, refreshable);
            }
        }
        return added;
    }

    /**
     * Records the sources a layer carries with it, so `getSourceConfig` can
     * answer for them.
     *
     * Only `addSource` used to register anything, and a layer added through
     * `addLayerRequest` arrives with its sources inline — the engine's own layer
     * service consumes them and the adapter never sees an `addSource` call. On
     * MapLibre that went unnoticed, because its override reads the live style
     * instead; on every other engine `getSourceConfig` returned null and the
     * style panel concluded a WMS was a plain tile service, since what tells
     * them apart is the source url.
     *
     * Registered under both spellings a caller may hold: the key as written, and
     * the `${layerId}:${key}` a composite's sources are registered under.
     */
    private trackInlineSources(layer: any): void {
        const sources = layer?.sources;
        if (!sources || typeof sources !== 'object') return;
        const layerId = layer?.id ?? layer?.metadata?.mapLayerId;
        for (const [key, source] of Object.entries(sources)) {
            if (!source || typeof source !== 'object') continue;
            const config = source as Record<string, unknown>;
            this.trackSourceAttribution(key, config);
            if (!this.sourceConfigs.has(key)) this.sourceConfigs.set(key, config);
            const scoped = typeof layerId === 'string' ? `${layerId}:${key}` : null;
            if (scoped && !this.sourceConfigs.has(scoped)) this.sourceConfigs.set(scoped, config);
        }
    }

    /**
     * Starts keeping a layer's computed sources current, if it asked.
     *
     * The engine registers a composite layer's sources under `layerId:key` and a
     * plain layer's under the key alone, so both spellings were collected and
     * whichever the engine actually knows is the one that gets refreshed.
     */
    private startRefreshing(layerId: string, declared: Array<{ sourceId: string; url: string }>): void {
        const candidates = [...declared, ...this.referencedComputedSources(layerId)];
        if (candidates.length === 0) return;
        const live = candidates.filter((entry) => this.getSource(entry.sourceId));
        if (live.length === 0) return;
        this.refresher ??= new InternalSourceRefresher({
            getSource: (sourceId) => this.getSource(sourceId),
            prepareUrl: (url) => this.withMapState(url),
            getZoom: () => this.getZoom(),
            getCentreLatitude: () => this.getCore().getViewportState().center[1],
            setSourceSilent: (sourceId, silent) => {
                if (silent) this.suppressBusySignalForSource(sourceId);
                else this.unsuppressBusySignalForSource(sourceId);
            },
            store: this.store,
        });
        this.refresher.watch(layerId, live);
    }

    /** The computed sources a layer draws, named rather than carried. */
    private referencedComputedSources(layerId: string): Array<{ sourceId: string; url: string }> {
        const entry = (this.store.getState().mapLayers ?? {})[layerId] as Record<string, unknown> | undefined;
        const ids = new Set<string>();
        if (typeof entry?.sourceId === 'string') ids.add(entry.sourceId);
        for (const sub of (Array.isArray(entry?.sublayers) ? entry.sublayers : []) as Array<Record<string, unknown>>) {
            if (typeof sub?.source === 'string') ids.add(sub.source);
        }
        return [...ids]
            .map((sourceId) => ({ sourceId, url: this.computedSources.get(sourceId) }))
            .filter((entry2): entry2 is { sourceId: string; url: string } => typeof entry2.url === 'string');
    }

    /** registerMapLayer appends at the top of `mapLayers`; when the engine inserted the
     *  layer at a hinted position, mirror that position in the store's key order so the
     *  legend and the engine agree on the stack. */
    private syncMapLayerOrder(layerId: string, options?: LayerInsertOptions): void {
        if (options?.beforeLayerId) {
            reorderMapLayers(this.store, layerId, options.beforeLayerId);
            return;
        }
        if (options?.afterLayerId) {
            const ids = Object.keys(this.store.getState().mapLayers ?? {}).filter((id) => id !== layerId);
            const idx = ids.indexOf(options.afterLayerId);
            if (idx !== -1) reorderMapLayers(this.store, layerId, ids[idx + 1] ?? null);
        }
    }

    private async addDecomposedComposite(layer: CompositeStyleLayerConfig, options?: LayerInsertOptions): Promise<boolean> {
        const logicalId = layer.id;
        const legendRole = (layer.metadata as Record<string, unknown> | undefined)?.legendRole ?? 'overlay';

        // Normalize sources to the same globally-addressable `${logicalId}:${key}` id
        // convention every other engine's composite-layer path uses (composite-layer-utils),
        // so store.mapLayers[id].sourceId (set by registerMapLayer below) actually
        // resolves to a source the engine registered.
        const normalized = normalizeCompositeLayer(layer);
        const sources = normalized?.sources ?? [];
        for (const source of sources) {
            this.engineRegisterCompositeSource(source.globalId, source.config);
        }

        // Add each sublayer individually; engine groups them under logicalLayerId
        let anySuccess = false;
        for (const sublayer of (layer.layers ?? [])) {
            const resolvedSource = (normalized && findNormalizedSource(normalized, (sublayer as any).source)?.globalId)
                ?? (sublayer as any).source;
            const sublayerWithMeta: any = {
                ...sublayer,
                source: resolvedSource,
                metadata: {
                    ...((sublayer as any).metadata ?? {}),
                    logicalLayerId: logicalId,
                    legendRole,
                },
            };
            const ok = await this.engineAddLayer(sublayerWithMeta, options);
            if (ok) anySuccess = true;
        }

        if (anySuccess) {
            registerMapLayer(this.store, layer);
            this.syncMapLayerOrder(logicalId, options);
            this.layerConfigStore.set(logicalId, { config: layer, options });
            this.applyConfigTransparency(logicalId, layer);
            const activeLayers = Object.keys(this.store.getState().mapLayers ?? {});
            this.events.emit({ type: 'layer-add', layerId: logicalId, activeLayers });
        }
        return anySuccess;
    }

    /**
     * Gives a layer an extra sublayer of its own, or takes it away again.
     *
     * Labels are the case this exists for. They are part of the layer, not a
     * layer beside it: one row in the legend, one delete button, one style
     * panel — and a legend that shows the classes *and* what the labels say.
     * A layer beside it got all four wrong.
     *
     * Every engine already draws a composite (`type: 'style'`) layer, so rather
     * than teaching four adapters to attach a sublayer to a live layer, the
     * layer is rebuilt from the config it was added with — which `addLayer`
     * keeps for exactly this kind of thing — as a composite carrying both. Its
     * place in the stack is preserved by re-adding it before whatever sat above.
     */
    async setExtraSubLayer(layerId: string, sublayer: Record<string, unknown> | null): Promise<boolean> {
        const current = this.getSubLayers(layerId);
        if (!current) return false;
        const kept = current.filter((entry) => (entry as { id?: string }).id !== sublayer?.id
            && !String((entry as { id?: string }).id ?? '').endsWith(EXTRA_SUBLAYER_SUFFIX));
        return this.setSubLayers(layerId, sublayer ? [...kept, sublayer] : kept);
    }

    /**
     * The sublayers a layer is drawing with, as the styler's style list reads
     * them: the config it was added with, with the paint the map is actually
     * using. `null` when the layer is not one this adapter added.
     */
    getSubLayers(layerId: string): Array<Record<string, unknown>> | null {
        const stored = this.layerConfigStore.get(layerId);
        const config = stored?.config as Record<string, unknown> | undefined;
        if (!config) return null;
        return this.originalSubLayers(config, layerId);
    }

    /**
     * Whether this layer can be rebuilt from the config it was added with.
     *
     * A layer whose sublayers come from a **remote style document** cannot: its
     * config carries a `url` and an empty `layers`, so re-adding it from a
     * sublayer list would either drop every sublayer or invent a composite the
     * style server knows nothing about. The paint of such a layer is still
     * editable in place (`updateLayerStyle`) — it is only the *list* that is
     * not ours to write.
     */
    canRebuildLayer(layerId: string): boolean {
        const config = this.layerConfigStore.get(layerId)?.config as Record<string, unknown> | undefined;
        if (!config) return false;
        // The test is whether the config *owns* its sublayers, not what it calls
        // itself: a remote style arrives as a `url` and an empty `layers`, and
        // by the time it is on the map its type may read as whatever the
        // resolved style draws. Asking about the type let a basemap of 111
        // sublayers offer an Add button that would have emptied it.
        if (typeof config.url !== 'string') return true;
        return Array.isArray(config.layers) && config.layers.length > 0;
    }

    /**
     * Replaces a layer's whole sublayer list.
     *
     * `setExtraSubLayer` can only ever hold one extra sublayer, which is all
     * labels needed. A style list is several styles over one source — a fill
     * and its own outline, a casing pair, one entry per rule — so adding,
     * deleting and reordering all need the list itself to be writable. Same
     * mechanism either way: the layer is rebuilt as a composite and re-added
     * where it stood, so its place in the stack and its legend row survive.
     */
    async setSubLayers(layerId: string, sublayers: Array<Record<string, unknown>>): Promise<boolean> {
        const stored = this.layerConfigStore.get(layerId);
        const config = stored?.config as Record<string, unknown> | undefined;
        if (!config) return false;
        // Refused rather than attempted: a remote style's sublayers are not in
        // the config, so rebuilding from them would replace a working basemap
        // with an empty one.
        if (!this.canRebuildLayer(layerId)) return false;
        // A layer with no sublayers at all would be removed and never re-added,
        // taking its legend row with it and leaving nothing to undo it from.
        if (sublayers.length === 0) return false;

        // A plain layer added with its source inline hands that object to its
        // sublayers as it becomes a composite, and a composite sublayer names
        // its source by key. Left inline, the re-add failed after the remove
        // had already happened, and the layer was gone.
        const sources: Record<string, unknown> = {
            ...((config.sources && typeof config.sources === 'object') ? config.sources as Record<string, unknown> : {}),
        };
        // The config holds the data a source was *added* with. A layer whose
        // data arrived later through setData — a drawn layer, a tool's result —
        // was added empty, so rebuilding from the config emptied it: restyling
        // a drawn polygon layer lost every polygon. The data the map draws now
        // is what the rebuilt layer has to keep.
        for (const [key, source] of Object.entries(sources)) {
            if (!source || typeof source !== 'object' || (source as { type?: unknown }).type !== 'geojson') continue;
            const live = this.getSourceData(`${layerId}:${key}`);
            if (live && typeof live === 'object') sources[key] = { ...source, data: live };
        }
        const inlineKeys = new Map<unknown, string>();
        const keyedSublayers = sublayers.map((sublayer) => {
            const source = sublayer.source;
            if (!source || typeof source !== 'object') return sublayer;
            let key = inlineKeys.get(source);
            if (!key) {
                key = 'source';
                for (let n = 2; key in sources; n += 1) key = `source-${n}`;
                sources[key] = source;
                inlineKeys.set(source, key);
            }
            return { ...sublayer, source: key };
        });

        const composite: Record<string, unknown> = {
            ...config,
            type: 'style',
            version: 8,
            sources,
            layers: keyedSublayers,
        };
        delete composite.paint;
        delete composite.layout;
        delete composite['source-layer'];
        if (inlineKeys.size > 0) delete composite.source;

        // Likewise the metadata: a key the config declared may have been
        // changed in the store since (a layer renamed, shown in the legend once
        // named, handed back by the draw tool), and the re-add would otherwise
        // register the value the layer was added with.
        const entry = (this.store.getState().mapLayers ?? {})[layerId] as Record<string, unknown> | undefined;
        if (entry && config.metadata && typeof config.metadata === 'object') {
            const metadata = { ...config.metadata as Record<string, unknown> };
            for (const key of Object.keys(metadata)) {
                if (key in entry) metadata[key] = entry[key];
            }
            composite.metadata = metadata;
        }

        // Whatever sat directly above it, so the rebuilt layer lands back in the
        // same place rather than on top of everything.
        const ids = Object.keys(this.store.getState().mapLayers ?? {});
        const above = ids[ids.indexOf(layerId) + 1];

        this.removeLayer(layerId);
        return this.addLayer(composite, above ? { beforeLayerId: above } : stored?.options);
    }

    /**
     * The sublayers a layer draws with *today*.
     *
     * The paint comes from the store, not from the config it was added with:
     * the style panel has usually just recoloured the layer, and rebuilding it
     * from the original config would throw that away — choosing labels would
     * undo the colouring they were chosen to go with.
     */
    private originalSubLayers(config: Record<string, unknown>, layerId: string): Array<Record<string, unknown>> {
        const entry = (this.store.getState().mapLayers ?? {})[layerId] as Record<string, unknown> | undefined;
        const live = Array.isArray(entry?.sublayers) ? entry!.sublayers as Array<Record<string, unknown>> : null;
        const paintOf = (id: unknown): Record<string, unknown> | undefined => {
            const match = live?.find((sub) => sub.id === id);
            const paint = match?.paint ?? (live ? undefined : entry?.paint);
            return paint && typeof paint === 'object' ? paint as Record<string, unknown> : undefined;
        };

        if (Array.isArray(config.layers)) {
            return (config.layers as Array<Record<string, unknown>>).map((sub) => {
                const paint = paintOf(sub.id);
                return paint ? { ...sub, paint } : sub;
            });
        }
        // A plain layer becomes the first sublayer of the composite it is about
        // to be; its own id is kept so paint edits keep addressing it.
        const { metadata: _metadata, ...rest } = config;
        const id = typeof config.id === 'string' ? config.id : layerId;
        const paint = paintOf(id) ?? (entry?.paint as Record<string, unknown> | undefined);
        return [{ ...rest, id, ...(paint ? { paint } : {}) }];
    }

    removeLayer(id: string): void {
        this.refresher?.unwatch(id);
        this.layerConfigStore.delete(id);
        this.engineRemoveLayer(id);
        unregisterMapLayer(this.store, id);
        const activeLayers = Object.keys(this.store.getState().mapLayers ?? {});
        this.events.emit({ type: 'layer-remove', layerId: id, activeLayers });
        this.removeOwnedLayers(id);
    }

    /**
     * Takes away the layers that only exist to accompany another one.
     *
     * The style panel's labels are a layer of their own — that is what makes
     * them work on every engine and switchable in the legend — but they are not
     * a dataset anybody asked for: leaving them behind when their layer goes
     * left country names floating over an empty map, with no row left to
     * switch them off by. A layer says who it belongs to with
     * `metadata.ownerLayerId`.
     */
    private removeOwnedLayers(ownerId: string): void {
        const layers = this.store.getState().mapLayers ?? {};
        for (const [layerId, entry] of Object.entries(layers)) {
            if ((entry as { ownerLayerId?: string })?.ownerLayerId === ownerId) {
                this.removeLayer(layerId);
            }
        }
    }

    /** Returns the layer config for every currently active layer, keyed by logical layer id. */
    getLayerConfigs(): Map<string, unknown> {
        const result = new Map<string, unknown>();
        for (const [id, entry] of this.layerConfigStore) {
            result.set(id, entry.config);
        }
        return result;
    }

    /**
     * The source-id candidates a layer draws with, tried in order — a composite's
     * sublayer names its source by local key, the engine registers it as
     * `<layerId>:<key>`. Mirrors `getLayerSourceRefs` in `webmapx-layer-overview.ts`
     * (kept duplicated rather than shared, since components must not be imported here).
     */
    private layerSourceCandidates(layerId: string, entry: Record<string, unknown>): string[][] {
        if (Array.isArray(entry.sublayers) && entry.sublayers.length > 0) {
            const keys = new Set<string>();
            for (const sub of entry.sublayers as Record<string, unknown>[]) {
                if (typeof sub.source === 'string') keys.add(sub.source);
            }
            return [...keys].map((key) => [`${layerId}:${key}`, key]);
        }
        if (typeof entry.sourceId === 'string') return [[entry.sourceId]];
        return [];
    }

    /** A layer's added-with config, with the store's live paint merged in — same idea as
     *  `originalSubLayers`, but returning the layer's own shape rather than forcing it
     *  into a composite, since this is for putting the layer straight back, not editing it. */
    private configWithLiveStyle(config: Record<string, unknown>, entry: Record<string, unknown>): Record<string, unknown> {
        if (Array.isArray(config.layers)) {
            const live = Array.isArray(entry.sublayers) ? entry.sublayers as Record<string, unknown>[] : null;
            if (!live) return config;
            const layers = (config.layers as Record<string, unknown>[]).map((sub) => {
                const match = live.find((s) => s.id === sub.id);
                const paint = match?.paint;
                return paint && typeof paint === 'object' ? { ...sub, paint } : sub;
            });
            return { ...config, layers };
        }
        const paint = entry.paint;
        return paint && typeof paint === 'object' ? { ...config, paint } : config;
    }

    /**
     * Snapshots a layer right before it is removed, so a caller (the legend's
     * undo row) can bring it back exactly as it was. Must run before `removeLayer`,
     * which drops the config this reads from `layerConfigStore`.
     */
    captureLayerSnapshot(layerId: string): LayerRemovalSnapshot | null {
        const baseConfig = this.layerConfigStore.get(layerId)?.config as Record<string, unknown> | undefined;
        const entry = (this.store.getState().mapLayers ?? {})[layerId] as Record<string, unknown> | undefined;
        if (!baseConfig || !entry) return null;

        const config = this.configWithLiveStyle(baseConfig, entry);

        const sourceData: Record<string, GeoJSON.FeatureCollection> = {};
        const sourceConfigs: Record<string, Record<string, unknown>> = {};
        for (const candidates of this.layerSourceCandidates(layerId, entry)) {
            for (const sourceId of candidates) {
                const data = this.getSourceData(sourceId);
                if (data && typeof data === 'object') {
                    sourceData[sourceId] = data as GeoJSON.FeatureCollection;
                    const sourceConfig = this.getSourceConfig(sourceId);
                    if (sourceConfig) sourceConfigs[sourceId] = sourceConfig;
                    break;
                }
            }
        }

        const ids = Object.keys(this.store.getState().mapLayers ?? {});
        const beforeLayerId = ids[ids.indexOf(layerId) + 1] ?? null;

        return { layerId, config, sourceData, sourceConfigs, entry: { ...entry }, beforeLayerId };
    }

    /** Replays a `captureLayerSnapshot` result: re-adds the layer with its data, then
     *  restores visibility/opacity (engine + store) and the rest of the captured
     *  UI-only metadata, then puts it back exactly where it sat in the stack. */
    async restoreLayerSnapshot(snapshot: LayerRemovalSnapshot): Promise<boolean> {
        // A composite (`type: 'style'`) layer carries its sources inline in `config.sources`
        // and re-registers them itself on `addLayer` — pre-registering those too would be
        // redundant. A plain layer only references its source by id, and nothing keeps that
        // source alive once the layer using it is gone, so it has to be recreated here first.
        const config = snapshot.config as Record<string, unknown>;
        const inlineKeys = Array.isArray(config.layers) && config.sources && typeof config.sources === 'object'
            ? new Set(Object.keys(config.sources as object))
            : new Set<string>();
        const prefix = `${snapshot.layerId}:`;
        for (const [sourceId, sourceConfig] of Object.entries(snapshot.sourceConfigs)) {
            const localKey = sourceId.startsWith(prefix) ? sourceId.slice(prefix.length) : sourceId;
            if (inlineKeys.has(localKey)) continue;
            this.addSource(sourceId, sourceConfig);
        }

        const options: LayerInsertOptions | undefined = snapshot.beforeLayerId
            ? { beforeLayerId: snapshot.beforeLayerId }
            : undefined;
        const added = await this.addLayer(snapshot.config, options);
        if (!added) return false;

        for (const [sourceId, data] of Object.entries(snapshot.sourceData)) {
            // `getSource(id).setData` rather than `setSourceData`: a plain layer's source was
            // just re-created through the raw `addSource` above, which registers it directly
            // under `id` on the engine core without going through the logical-layer executor's
            // own id translation — the same reason `webmapx-map.ts`'s per-vertex draw updates
            // use `getSource(id)?.setData` instead of `setSourceData` too.
            this.getSource(sourceId)?.setData(data);
        }

        if (typeof snapshot.entry.visible === 'boolean') {
            this.setLayerVisibility(snapshot.layerId, snapshot.entry.visible);
        }
        if (typeof snapshot.entry.transparency === 'number' && snapshot.entry.transparency > 0) {
            this.setLayerOpacity(snapshot.layerId, (100 - snapshot.entry.transparency) / 100);
        }

        const current = this.store.getState().mapLayers ?? {};
        const fresh = current[snapshot.layerId];
        if (fresh) {
            this.store.dispatch({
                mapLayers: { ...current, [snapshot.layerId]: { ...fresh, ...snapshot.entry } },
            }, 'UI');
        }

        this.moveLayer(snapshot.layerId, snapshot.beforeLayerId);
        return true;
    }

    /** Returns stored layer configs in current stack order (bottom to top), then clears the store. */
    protected drainLayerConfigs(): Array<{ config: unknown; options?: LayerInsertOptions }> {
        const order = Object.keys(this.store.getState().mapLayers ?? {});
        const result = order
            .map(id => this.layerConfigStore.get(id))
            .filter((e): e is { config: unknown; options?: LayerInsertOptions } => e !== undefined);
        this.layerConfigStore.clear();
        this.store.dispatch({ mapLayers: {} }, 'INIT');
        return result;
    }

    /** Repositions `layerId` immediately below `beforeLayerId` (or to the top if null/undefined). */
    moveLayer(layerId: string, beforeLayerId?: string | null): void {
        this.getLogicalLayerExecutor().moveLayer(layerId, beforeLayerId);
        reorderMapLayers(this.store, layerId, beforeLayerId);
        const activeLayers = Object.keys(this.store.getState().mapLayers ?? {});
        this.events.emit({ type: 'layer-reorder', layerId, activeLayers });
    }

    /**
     * Repaints one sublayer, and mirrors the new paint into `store.mapLayers` so
     * everything reading the style from the store — the legend, and a save that
     * writes the layer back out — reflects it.
     *
     * The mirror lives here for the same reason `setLayerVisibility`'s does: two
     * callers keeping their own copy in step is exactly how engine and store
     * drifted apart before. A style edit that only reached the engine left the
     * legend showing the colours the layer used to have.
     */
    updateLayerStyle(layerId: string, subLayerId: string, partialPaint: Record<string, unknown>): boolean {
        const applied = this.getLogicalLayerExecutor().updateLayerStyle(layerId, subLayerId, partialPaint);
        if (applied) this.mirrorPaintToStore(layerId, subLayerId, partialPaint);
        return applied;
    }

    /**
     * A sublayer's name and legend wording, written without a rebuild.
     *
     * Two places, because they answer two readers: `store.mapLayers` is what
     * the legend draws from, and the kept config is what `getSubLayers` and
     * every later rebuild start from — updating only the store would make the
     * next rebuild quietly put the old name back.
     */
    setSubLayerMetadata(layerId: string, subLayerId: string, metadata: Record<string, unknown> | null): boolean {
        const withMetadata = (sub: Record<string, unknown>): Record<string, unknown> => {
            const { metadata: _previous, ...rest } = sub;
            return metadata ? { ...rest, metadata } : rest;
        };

        const current = this.store.getState().mapLayers ?? {};
        const entry = current[layerId] as Record<string, unknown> | undefined;
        const sublayers = Array.isArray(entry?.sublayers) ? entry!.sublayers as Record<string, unknown>[] : null;
        // Only a composite: a plain layer's `metadata` is the *layer's*, and
        // renaming a style there would rename the layer.
        if (!entry || !sublayers?.some((sub) => String(sub.id ?? '') === subLayerId)) return false;

        this.store.dispatch({
            mapLayers: {
                ...current,
                [layerId]: {
                    ...entry,
                    sublayers: sublayers.map((sub) => (String(sub.id ?? '') === subLayerId ? withMetadata(sub) : sub)),
                },
            },
        }, 'UI');

        const stored = this.layerConfigStore.get(layerId);
        const config = stored?.config as Record<string, unknown> | undefined;
        if (stored && config && Array.isArray(config.layers)) {
            this.layerConfigStore.set(layerId, {
                ...stored,
                config: {
                    ...config,
                    layers: (config.layers as Record<string, unknown>[])
                        .map((sub) => (String(sub.id ?? '') === subLayerId ? withMetadata(sub) : sub)),
                },
            });
        }
        return true;
    }

    private mirrorPaintToStore(layerId: string, subLayerId: string, partialPaint: Record<string, unknown>): void {
        const current = this.store.getState().mapLayers ?? {};
        const entry = current[layerId] as Record<string, unknown> | undefined;
        if (!entry) return;

        const merge = (existing: unknown): Record<string, unknown> => ({
            ...(existing && typeof existing === 'object' ? existing as Record<string, unknown> : {}),
            ...partialPaint,
        });

        // A composite layer keeps its paint per sublayer; a standard layer keeps
        // it at the top level and is addressed with subLayerId === layerId.
        const sublayers = Array.isArray(entry.sublayers) ? entry.sublayers as Record<string, unknown>[] : null;
        const updated = sublayers
            ? {
                ...entry,
                sublayers: sublayers.map((sub) =>
                    String(sub.id ?? '') === subLayerId ? { ...sub, paint: merge(sub.paint) } : sub),
            }
            : { ...entry, paint: merge(entry.paint) };

        this.store.dispatch({ mapLayers: { ...current, [layerId]: updated } }, 'UI');
    }

    /** Engine-agnostic: delegates the actual rendering to whichever executor the concrete
     *  adapter is bound to, and mirrors the change into store.mapLayers so anything reading
     *  visibility from the store (the legend, story steps, etc.) stays in sync automatically —
     *  callers no longer need to dispatch this themselves. */
    setLayerVisibility(layerId: string, visible: boolean): void {
        this.getLogicalLayerExecutor().setLayerVisibility(layerId, visible);
        const current = this.store.getState().mapLayers ?? {};
        const entry = current[layerId];
        if (entry && entry.visible !== visible) {
            this.store.dispatch({ mapLayers: { ...current, [layerId]: { ...entry, visible } } }, 'UI');
        }
    }

    /** Engine-agnostic counterpart to setLayerVisibility — see its comment. `opacity` is the
     *  0-1 fraction the engine expects; the store tracks the inverse as `transparency` (0-100,
     *  matching the legend's slider). */
    setLayerOpacity(layerId: string, opacity: number): void {
        this.getLogicalLayerExecutor().setLayerOpacity(layerId, opacity);
        const transparency = Math.round((1 - opacity) * 100);
        const current = this.store.getState().mapLayers ?? {};
        const entry = current[layerId];
        if (entry && entry.transparency !== transparency) {
            this.store.dispatch({ mapLayers: { ...current, [layerId]: { ...entry, transparency } } }, 'UI');
        }
    }

    /** Engine-agnostic counterpart to setLayerVisibility — the engine only does the engine
     *  work in `engineSetTerrainEnabled`; mirroring the result into `store.terrainEnabled`
     *  happens here, so every engine (and every caller) stays in sync automatically.
     *  Nothing is dispatched when the engine reports the change was not applied. */
    setTerrainEnabled(enabled: boolean, terrainSource?: unknown): boolean {
        const applied = this.engineSetTerrainEnabled(enabled, terrainSource);
        if (applied && this.store.getState().terrainEnabled !== enabled) {
            this.store.dispatch({ terrainEnabled: enabled }, 'UI');
        }
        return applied;
    }

    /** Engine-specific terrain toggle. Default: engine has no terrain support. */
    protected engineSetTerrainEnabled(_enabled: boolean, _terrainSource?: unknown): boolean {
        return false;
    }

    removeSource(id: string): void {
        // Unregister all layers whose sourceId matches this source before delegating
        // to the engine. Only the store knows which layer IDs were registered under
        // this source — the engine must not call unregisterMapLayer in removeSource.
        const layers = this.store.getState().mapLayers ?? {};
        for (const [layerId, meta] of Object.entries(layers)) {
            if ((meta as any).sourceId === id) {
                unregisterMapLayer(this.store, layerId);
                const activeLayers = Object.keys(this.store.getState().mapLayers ?? {});
                this.events.emit({ type: 'layer-remove', layerId, activeLayers });
            }
        }
        this.sourceAttributions.delete(id);
        this.engineRemoveSource(id);
    }

    // ── Engine hooks (implement in each concrete adapter) ────────────────────

    /**
     * Engine-specific layer add. Return true if the layer was accepted and added.
     * Default: try the logical-layer executor first, fall back to the engine core for
     * inline/native layer defs. Override only when the engine needs extra routing.
     */
    protected async engineAddLayer(layer: any, options?: LayerInsertOptions): Promise<boolean> {
        const success = await this.getLogicalLayerExecutor().addLayer(layer, options);
        if (success) return true;
        return this.getCore().addLayer(layer, options);
    }

    /** Engine-specific layer remove. */
    protected engineRemoveLayer(id: string): void {
        this.getLogicalLayerExecutor().removeLayer(id);
        this.getCore().removeLayer(id);
    }

    /** Engine-specific source remove. */
    protected engineRemoveSource(id: string): void {
        this.computedSources.delete(id);
        this.unsuppressBusySignalForSource(id);
        this.getCore().removeSource(id);
    }

    /** Engine-specific source add. */
    protected engineAddSource(id: string, config: any): void {
        this.getCore().addSource(id, config);
    }

    /**
     * Registers a composite layer source. Override in engines that need format conversion
     * (e.g. MapLibre: webmapx SourceConfig → native MapLibre source object).
     * Default falls back to engineAddSource.
     */
    protected engineRegisterCompositeSource(id: string, config: unknown): void {
        this.engineAddSource(id, config);
    }

    // ── Shared engine accessors (implement in each concrete adapter) ─────────

    /** Returns the engine's core service (handles addSource/removeSource/getSource/etc). */
    protected abstract getCore(): IMapCore;

    /** Returns the logical-layer executor used for catalog/source-data fallbacks. */
    protected abstract getLogicalLayerExecutor(): DeferredLogicalLayerExecutor;

    /** Returns the marker service, or null if not yet bound. */
    protected abstract getMarkerService(): MarkerService | null;

    // ── Shared pass-through implementations ──────────────────────────────────

    getSource(id: string): ISource | undefined {
        return this.getCore().getSource(id) ?? (
            this.hasSourceData(id)
                ? { id, setData: (data: GeoJSON.FeatureCollection) => { this.getLogicalLayerExecutor().setSourceData(id, data); } }
                : undefined
        );
    }

    suppressBusySignalForSource(sourceId: string): void {
        this.getCore().suppressBusySignalForSource(sourceId);
    }

    unsuppressBusySignalForSource(sourceId: string): void {
        this.getCore().unsuppressBusySignalForSource(sourceId);
    }

    addMarker(id: string, lngLat: LngLat, options?: MarkerOptions): void {
        this.getMarkerService()?.add(id, lngLat, options);
    }

    moveMarker(id: string, lngLat: LngLat): void {
        this.getMarkerService()?.move(id, lngLat);
    }

    removeMarker(id: string): void {
        this.getMarkerService()?.remove(id);
    }

    // ── Camera / core pass-throughs ──────────────────────────────────────────
    // Plain delegation to the engine core. Engines override only where their
    // behaviour actually differs — anything not overridden below is identical
    // across all engines by construction.

    initialize(containerId: string, options?: MapInitOptions): void {
        this.getCore().initialize(containerId, options);
        if (options?.backgroundColor) {
            this.setBackgroundColor(options.backgroundColor);
        }
        // A configured projection an engine cannot draw in is otherwise silent:
        // the map comes up in Web Mercator and looks like the config was ignored,
        // which is exactly what happened. Engines that support one report it from
        // `getProjection()`; the others answer null.
        if (options?.projection && this.getProjection() === null) {
            console.warn(`[projection] this engine has no runtime projection support, so "${options.projection}" was not applied. Use the OpenLayers adapter for a map in a chosen projection.`);
        }
    }

    /**
     * Paints a colour behind everything the map draws.
     *
     * A map with no background layer otherwise shows the engine's own default,
     * and those defaults disagree: black for a Cesium globe and the space
     * around it, the page's background through a transparent canvas elsewhere.
     * A palaeogeography map has no basemap by definition, so this is what "the
     * sea" is made of.
     *
     * Remembered rather than applied once, because the engine can be replaced
     * under the same map element — switching to Cesium must not lose the
     * colour — and because a colour set before the engine is ready has to be
     * applied when it is.
     */
    setBackgroundColor(color: string | null): boolean {
        this.backgroundColor = color;
        return this.engineSetBackgroundColor(color);
    }

    /** The colour last asked for, whether or not the engine could apply it. */
    getBackgroundColor(): string | null {
        return this.backgroundColor;
    }

    protected backgroundColor: string | null = null;

    /** Engine-specific background paint. Default: engine cannot paint one. */
    protected engineSetBackgroundColor(_color: string | null): boolean {
        return false;
    }

    getViewportState() {
        return this.getCore().getViewportState();
    }

    setViewport(center: [number, number], zoom: number, options?: ViewportChangeOptions): void {
        this.getCore().setViewport(center, zoom, options);
    }

    getZoom(): number {
        return this.getCore().getZoom();
    }

    setZoom(level: number): void {
        this.getCore().setZoom(level);
    }

    getBearing(): number {
        return this.getCore().getBearing();
    }

    setBearing(bearing: number): void {
        this.getCore().setBearing(bearing);
    }

    getPitch(): number {
        return this.getCore().getPitch();
    }

    setPitch(pitch: number): void {
        this.getCore().setPitch(pitch);
    }

    resetNorth(): void {
        this.getCore().resetNorth();
    }

    resetNorthPitch(): void {
        this.getCore().resetNorthPitch();
    }

    fitBounds(bbox: [number, number, number, number]): void {
        this.getCore().fitBounds(bbox);
    }

    setCursor(cursor: string): void {
        this.getCore().setCursor(cursor);
    }

    setPanEnabled(enabled: boolean): void {
        this.getCore().setPanEnabled(enabled);
    }

    /** Default: nothing to do — most engines' canvases already have touch-action: none. */
    setTouchCaptureEnabled(_enabled: boolean): void {}

    setDoubleClickZoomEnabled(enabled: boolean): void {
        this.getCore().setDoubleClickZoomEnabled(enabled);
    }

    project(coords: LngLat): Pixel {
        return this.getCore().project(coords);
    }

    unproject(pixel: Pixel): LngLat | null {
        return this.getCore().unproject(pixel);
    }

    getNavigationCapabilities(): NavigationCapabilities {
        return this.getCore().getNavigationCapabilities();
    }

    /**
     * Source types this engine's layer services can draw. The floor every
     * engine meets is raster tiles and GeoJSON; an engine that draws more
     * (vector tiles, a DEM) says so by overriding this.
     */
    protected drawableSourceTypes(): ReadonlySet<string> {
        return BASE_DRAWABLE_SOURCE_TYPES;
    }

    /**
     * Archive protocols this engine reads tiles through, such as `pmtiles`. A
     * source addressed by one is only drawable where the engine registered it:
     * elsewhere its url is not a URL at all, and the layer comes up empty
     * without a word. None by default.
     */
    protected tileProtocols(): ReadonlySet<string> {
        return NO_TILE_PROTOCOLS;
    }

    canDrawSource(source: { type: string; url?: unknown; tiles?: unknown; crs?: unknown }): boolean {
        if (typeof source?.type !== 'string' || !this.drawableSourceTypes().has(source.type)) return false;
        // A raw spec names its tiles `tiles` (MapLibre's spelling); a loaded config has them as `url` too.
        const first = (value: unknown) => (Array.isArray(value) ? value[0] : value);
        const url = first(source.url) ?? first(source.tiles);
        const protocol = typeof url === 'string' ? /^([a-z][a-z0-9+.-]*):\/\//i.exec(url)?.[1]?.toLowerCase() : undefined;
        if (protocol && TILE_PROTOCOLS.has(protocol) && !this.tileProtocols().has(protocol)) return false;
        // A COG that cannot be placed would draw nothing and say nothing. Relief is computed from Web Mercator files only.
        return protocol !== 'cog' || typeof source.crs !== 'string'
            || (source.type === 'raster-dem' ? isWebMercator(source.crs) : isKnownCrs(source.crs));
    }

    canDrawLayerType(_type: string): boolean {
        return true;
    }

    getTerrainSourceKind(): TerrainSourceKind | null {
        return null;
    }

    /** Flat Web Mercator: what an engine draws when it says nothing else. */
    getViewProjections(): readonly string[] {
        return MERCATOR_ONLY;
    }

    getElevation(lngLat: LngLat): number | null {
        return this.getCore().getElevation?.(lngLat) ?? null;
    }

    /** Default: engine has no terrain support (see setTerrainEnabled/engineSetTerrainEnabled). */
    isTerrainEnabled(): boolean | null {
        return null;
    }

    /**
     * Engine-agnostic counterpart to setLayerVisibility/setTerrainEnabled: the engine half
     * lives in `engineSetProjection`, the store mirror happens here. Mirrors the projection
     * the engine actually ended up with (`getProjection()`), not the requested one, so
     * normalisation by the engine is reflected. Nothing is dispatched when unsupported.
     */
    setProjection(projection: string | MapProjectionState): boolean {
        const applied = this.engineSetProjection(projection);
        if (applied) {
            this.store.dispatch({ mapProjection: this.getProjection() }, 'UI');
        }
        return applied;
    }

    /** Engine-specific projection switch. Default: engine has no runtime projection switching. */
    protected engineSetProjection(_projection: string | MapProjectionState): boolean {
        return false;
    }

    /** Reads live engine state (not the store mirror). `null` = engine has no projection support. */
    getProjection(): MapProjectionState | null {
        return null;
    }

    // ── Logical-layer pass-throughs ──────────────────────────────────────────

    /** Alias of removeLayer — logical and native removal follow the same path. */
    removeLogicalLayer(layerId: string): void {
        this.removeLayer(layerId);
    }

    /**
     * The layer service's cheap answer when it has one; otherwise `getSourceData`
     * itself, including any engine override of it (MapLibre also tries native
     * source ids), so an engine without a cheap path answers exactly as before.
     */
    hasSourceData(sourceId: string): boolean {
        if (this.getLogicalLayerExecutor().hasSourceData?.(sourceId)) return true;
        return this.getSourceData(sourceId) !== null;
    }

    getSourceData(sourceId: string): GeoJSON.FeatureCollection | string | null {
        return this.getCore().getSourceData(sourceId) ?? this.getLogicalLayerExecutor().getSourceData(sourceId);
    }

    /**
     * Replaces a source's features, and records that in the layer config.
     *
     * The record is the point. `layerConfigStore` is what a layer is rebuilt
     * from — `setSubLayers` re-adds it as a composite — and without this the
     * config still held the features as they were when the layer was *added*,
     * so any later write was thrown away by an unrelated change: the styler's
     * neighbour colouring writes a class index per feature, and adding or
     * deleting a style reverted the map to one grey fallback. Drawn features,
     * pushed into an empty source vertex by vertex, would go the same way.
     *
     * Mirrored here rather than read back from the engine when rebuilding: the
     * generic layer says what the map holds, and asking the engine to confirm
     * it is how the two drift apart in the first place. Same rule as the paint
     * and visibility mirrors above.
     */
    setSourceData(sourceId: string, data: GeoJSON.FeatureCollection): boolean {
        const applied = this.getLogicalLayerExecutor().setSourceData(sourceId, data);
        if (applied) this.recordSourceData(sourceId, data);
        return applied;
    }

    /** Writes the new features into every stored layer config that declares this source. */
    private recordSourceData(sourceId: string, data: GeoJSON.FeatureCollection): void {
        for (const [layerId, stored] of this.layerConfigStore) {
            const config = (stored as { config?: unknown }).config as Record<string, unknown> | undefined;
            const sources = config?.sources;
            if (!config || !sources || typeof sources !== 'object') continue;

            let changed = false;
            const updated: Record<string, unknown> = { ...(sources as Record<string, unknown>) };
            for (const [key, value] of Object.entries(updated)) {
                // A composite's source is registered as `<layerId>:<key>`; a
                // plain layer's keeps the key it was declared with.
                if (sourceId !== key && sourceId !== `${layerId}:${key}`) continue;
                if (!value || typeof value !== 'object') continue;
                if ((value as { type?: unknown }).type !== 'geojson') continue;
                updated[key] = { ...(value as Record<string, unknown>), data };
                changed = true;
            }
            if (changed) {
                this.layerConfigStore.set(layerId, { ...stored, config: { ...config, sources: updated } });
            }
        }
    }

    queryLayerFeatures(layerId: string, options?: QueryLayerFeaturesOptions): Promise<GeoJSON.FeatureCollection> {
        return this.getLogicalLayerExecutor().queryLayerFeatures(layerId, options);
    }

    countLayerFeatures(layerId: string, options?: QueryLayerFeaturesOptions): Promise<LayerFeatureCount | null> {
        return this.getLogicalLayerExecutor().countLayerFeatures(layerId, options);
    }

    getLayerSourceLayers(layerId: string): string[] {
        return this.getLogicalLayerExecutor().getLayerSourceLayers(layerId);
    }
}
