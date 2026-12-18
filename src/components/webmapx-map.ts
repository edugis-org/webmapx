import { IMap, LayerInsertOptions } from '../map/IMapInterfaces';
import { createMapAdapter, DEFAULT_ADAPTER_NAME } from '../map/adapter-registry';
import type {
  ActiveLayerStateEntry,
  AnyLayerConfig,
  AppConfig,
  CatalogConfig,
  CompositeStyleLayerConfig,
  LayerDataConfig,
  MapConfig,
  SourceConfig,
  SubLayerSpec,
  ToolsConfig,
} from '../config/types';
import {
  getMapScopedStorageKey,
  resolveAdapterSelection
} from '../config/adapter-resolution';
import { saveMapState, consumeMapState } from '../map/map-state-persistence';
import { getPermalinkStateForIndex, getMapDomIndex } from '../utils/permalink';
import { setConfiguredAppearance } from '../utils/appearance';
import { ToolManager } from '../tools/tool-manager';
import {
  rememberSingleGroupInsertSlotForGroup,
  resolveSingleGroupInsertionOptionsForGroup,
} from './internal/single-group-policy';
import { resolveLegendRoleForLayer } from './internal/legend-role-policy';
import { resolveGeoJSONSources, type MapViewContext, type PagedSourceContinuation } from '../map/geojson-loader';
import { archiveProtocolOf } from '../map/archive-urls';
import { metadataLabel } from '../utils/layer-label';
import { resolvePortolanSources, portolanTarget, loadPortolanCollection } from '../map/portolan-sources';
import { nodeOffers } from '../utils/portolan-catalog';
import { viewBox } from '../map/wfs-requests';

/** The web-mercator world, as far north and south as a map can show. */
const WORLD_EXTENT: [number, number, number, number] = [-180, -85.0511, 180, 85.0511];

/**
 * The zoom-to extent for a layer whose source loads per map view (a WFS too
 * large to load whole). What is loaded is only the current view, so an extent
 * worked out from the data would zoom to where the map already is. Without
 * stated bounds the extent is unknown, which means the whole world.
 */
function withPerViewExtent(metadata: unknown, sources: Record<string, any> | undefined): any {
  const meta = (metadata && typeof metadata === 'object') ? metadata as Record<string, unknown> : undefined;
  if (Array.isArray(meta?.bounds) && meta.bounds.length === 4) return metadata;
  const perView = Object.values(sources ?? {}).find((s) => s && s.wfsPerView);
  if (!perView) return metadata;
  const bounds = Array.isArray(perView.bounds) && perView.bounds.length === 4 ? perView.bounds : WORLD_EXTENT;
  return { ...(meta ?? {}), bounds };
}
import { timeOf } from '../utils/map-clock';
import { applyMapState } from '../utils/internal-sources';
import { inlineLayerSources } from '../map/layer-source-resolver';
import { showToast } from '../utils/toast';
import { whileLayerPending } from '../store/pending-layers';
import {
  bindStyleToCollection,
  fallbackStyle,
  isStacCollection,
  mosaicSource,
  mosaicStyle,
  portolanLayerMetadata,
  chosenRender,
  rasterStyle,
  readPortolanCollection,
} from '../utils/portolan-collection';

const MAP_VIEW_SLOT = 'map-view';
const MAP_SURFACE_CLASS = 'webmapx-map__surface';
const MAP_ADAPTER_ATTRIBUTE = 'adapter';

/** Event detail for webmapx-config-ready */
export interface ConfigReadyEventDetail {
  config: AppConfig;
  map: WebmapxMapElement;
}

type LayerInformation = {
  layer: AnyLayerConfig;
};

import type { LegendRole } from './internal/legend-role-policy';
import { buildLayerDefinition, type LayerDefinitionResult } from '../utils/layer-definition';
import { setupMapAccessibility, type MapAccessibilityHandle } from './internal/map-accessibility';

type LayerRequest = Record<string, unknown>;
type ActiveLayerStateObject = Exclude<ActiveLayerStateEntry, string>;

/**
 * Lightweight map wrapper that keeps the map canvas and overlay tools grouped
 * without using Shadow DOM. Consumers provide one child with slot="map-view"
 * for the mapping library plus any number of default children for tools.
 *
 * Stores configuration and makes it available to child tool components.
 * Tools can access config via `this.closest('webmapx-map')?.config`.
 */
export class WebmapxMapElement extends HTMLElement {
  private initialStateLayersApplied = false;
  private activeAdapterName: string | null = null;
  private runtimeStyleLayerCounter = 0;
  /** Why layers were refused, by layer id; cleared when the layer is tried again. */
  private readonly layerFailures = new Map<string, string>();
  private readonly styleLayerCache = new Map<string, Promise<LayerInformation | null>>();
  private readonly singleGroupInsertSlotByGroup = new Map<string, LayerInsertOptions>();
  private readonly singleGroupLegendRoleByGroup = new Map<string, LegendRole>();
  private logicalLayerOrder: string[] = [];
  private readonly logicalLayerRole = new Map<string, LegendRole>();
  private readonly dynamicLayerRequests = new Map<string, { request: LayerRequest; fallback?: LayerRequest | string; options?: LayerInsertOptions }>();
    // Only one connectedCallback/disconnectedCallback allowed. Add event listener in the main one.
    connectedCallback(): void {
      this.upsertAndStyleSurface();
      this.observeSurfaceChanges();
      this.addEventListener('add-layer', this.handleLayerAddRequest as unknown as EventListener);
      this.addEventListener('webmapx-add-layer', this.handleAddLayerEvent as unknown as EventListener);
      this.addEventListener('webmapx-remove-layer', this.handleRemoveLayerEvent as EventListener);
      this.addEventListener('webmapx-add-source', this.handleAddSourceEvent as EventListener);
      this.addEventListener('webmapx-remove-source', this.handleRemoveSourceEvent as EventListener);
      this.addEventListener('webmapx-set-source-data', this.handleSetSourceDataEvent as EventListener);
      this.addEventListener('webmapx-suppress-busy-for-source', this.handleSuppressBusyForSource as EventListener);
      this.addEventListener('webmapx-unsuppress-busy-for-source', this.handleUnsuppressBusyForSource as EventListener);
      this.addEventListener('dragover', this.handleFileDragOver);
      this.addEventListener('drop', this.handleFileDrop);
    }

    disconnectedCallback(): void {
      this.surfaceObserver?.disconnect();
      this.mapAccessibility?.dispose();
      this.mapAccessibility = null;
      this.removeEventListener('add-layer', this.handleLayerAddRequest as unknown as EventListener);
      this.removeEventListener('webmapx-add-layer', this.handleAddLayerEvent as unknown as EventListener);
      this.removeEventListener('webmapx-remove-layer', this.handleRemoveLayerEvent as EventListener);
      this.removeEventListener('webmapx-add-source', this.handleAddSourceEvent as EventListener);
      this.removeEventListener('webmapx-remove-source', this.handleRemoveSourceEvent as EventListener);
      this.removeEventListener('webmapx-set-source-data', this.handleSetSourceDataEvent as EventListener);
      this.removeEventListener('webmapx-suppress-busy-for-source', this.handleSuppressBusyForSource as EventListener);
      this.removeEventListener('webmapx-unsuppress-busy-for-source', this.handleUnsuppressBusyForSource as EventListener);
      this.removeEventListener('dragover', this.handleFileDragOver);
      this.removeEventListener('drop', this.handleFileDrop);
    }

    private handleFileDragOver = (e: DragEvent): void => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    private handleFileDrop = (e: DragEvent): void => {
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      e.preventDefault();
      void this.handleDroppedFiles(Array.from(files));
    };

    private async handleDroppedFiles(files: File[]): Promise<void> {
      await this.addFilesAsLayers(files);
    }

    /** Public API for tools to trigger file import (same logic as dropping files on the map). */
    public async addFilesAsLayers(files: File[]): Promise<void> {
      this.adapter?.store.dispatch({ mapBusy: true }, 'UI');
      try {
        await this.processDroppedFiles(files);
      } finally {
        this.adapter?.store.dispatch({ mapBusy: false }, 'UI');
      }
    }

    /**
     * If a single dropped file is a webmapx config, stage it in IndexedDB
     * and reload the page so app init picks it up.
     */
    private async tryHandleDroppedConfig(files: File[]): Promise<boolean> {
      if (files.length !== 1) return false;
      const file = files[0];
      const { sniffFile } = await import('../utils/file-sniff');
      const result = await sniffFile(file);
      if (result.kind !== 'webmapx-config') return false;

      const { storeDroppedConfig } = await import('../utils/dropped-config');
      await storeDroppedConfig(await file.text());
      window.location.reload();
      return true;
    }

    private async processDroppedFiles(files: File[]): Promise<void> {
      if (await this.tryHandleDroppedConfig(files)) {
        return;
      }
      const { sniffBlob } = await import('../utils/file-sniff');
      const { groupDroppedFiles, buildLayerConfigsFromGroup } = await import('../utils/dropped-layer-builder');
      const layerPicker = async (filename: string, layers: import('../workers/spatial.worker').GpkgLayerInfo[]) => {
        const { showLayerPickerDialog } = await import('../utils/layer-picker-dialog');
        return showLayerPickerDialog(filename, layers);
      };
      type FileSniffResult = Awaited<ReturnType<typeof sniffBlob>>;
      const formatResult = (name: string, size: number, result: FileSniffResult, indent: string): string[] => {
        const sizeKb = (size / 1024).toFixed(1);
        const lines = [`${indent}${name} (${sizeKb} KB): ${result.description}`];
        for (const child of result.children ?? []) {
          lines.push(...formatResult(child.path, child.size, child.result, indent + '  '));
        }
        return lines;
      };

      const groups = await groupDroppedFiles(files);
      const unhandled: string[] = [];
      for (const group of groups) {
        const configs = await buildLayerConfigsFromGroup(group, layerPicker);
        if (configs.length > 0) {
          for (const config of configs) {
            if (this.adapter?.hasLayer(config.id)) {
              const baseId = config.id;
              let n = 1;
              while (this.adapter.hasLayer(`${baseId}_${n}`)) n++;
              const newId = `${baseId}_${n}`;
              const prefix = `${baseId}:`;
              const newPrefix = `${newId}:`;
              config.id = newId;
              config.sources = Object.fromEntries(
                Object.entries(config.sources ?? {}).map(([key, value]) => [
                  key.startsWith(prefix) ? newPrefix + key.slice(prefix.length) : key,
                  value,
                ])
              );
              config.layers = (config.layers ?? []).map((layer) => ({
                ...layer,
                id: layer.id?.startsWith(prefix) ? newPrefix + layer.id.slice(prefix.length) : layer.id,
                source: layer.source?.startsWith(prefix) ? newPrefix + layer.source.slice(prefix.length) : layer.source,
              }));
            }
            if (Object.keys(config.sources ?? {}).length > 0) {
              await this.addLayerRequest(config as unknown as Record<string, unknown>);
            }
          }
          continue;
        }
        for (const item of group) {
          const result = await sniffBlob(item.blob);
          unhandled.push(...formatResult(item.name, item.blob.size, result, ''));
        }
      }
      if (unhandled.length > 0) {
        void showToast(unhandled.join('<br>'), { variant: 'warning', duration: 16000 });
      }
    }

    private async handleAddLayerEvent(e: CustomEvent) {
      const detail = (e.detail ?? {}) as Record<string, unknown>;
      const options = {
        ...(typeof detail.beforeLayerId === 'string' ? { beforeLayerId: detail.beforeLayerId } : {}),
        ...(typeof detail.afterLayerId === 'string' ? { afterLayerId: detail.afterLayerId } : {}),
      };

      const fallbackFromPayload = this.resolveFallbackFromRequest(detail);
      const success = await this.addLayerRequest(detail, fallbackFromPayload, options);
      if (!success) {
        const catalogLayerId = this.resolveCatalogLayerIdFromAddLayerDetail(detail);
        this.dispatchEvent(new CustomEvent('webmapx-addlayer-failed', {
          detail: {
            ...(catalogLayerId ? { layerId: catalogLayerId } : {}),
            request: detail,
          },
          bubbles: true,
          composed: true
        }));
      }
    }

    private handleRemoveLayerEvent(e: CustomEvent) {
        this.removeInlineLayer(e.detail);
    }

    /**
     * Removes a layer added via addLayerRequest and clears its tracking
     * (logical order, legend role) so later background insertions stay correct.
     */
    public removeInlineLayer(layerId: string): void {
        if (!this.adapter) return;
        this.dynamicLayerRequests.delete(layerId);
        this.adapter.removeLayer(layerId);
        this.removeFromLogicalOrder(layerId);
        this.logicalLayerRole.delete(layerId);
    }

    private handleAddSourceEvent(e: CustomEvent) {
        if (this.adapter) {
            this.adapter.addSource(e.detail.id, e.detail.config);
        }
    }

    private handleRemoveSourceEvent(e: CustomEvent) {
        if (this.adapter) {
            this.adapter.removeSource(e.detail);
        }
    }

    private handleSetSourceDataEvent(e: CustomEvent) {
        const source = this.adapter?.getSource(e.detail.id);
        if (source) {
            source.setData(e.detail.data);
        }
    }

    private handleSuppressBusyForSource(e: CustomEvent) {
        if (this.adapter) {
            this.adapter.suppressBusySignalForSource(e.detail);
        }
    }

    private handleUnsuppressBusyForSource(e: CustomEvent) {
        if (this.adapter) {
            this.adapter.unsuppressBusySignalForSource(e.detail);
        }
    }

    /** Handles add-layer events from the layer tree */
    private async handleLayerAddRequest(e: CustomEvent) {
      const detail = this.toRecord(e.detail);
      const layerInformation = this.toLayerInformation(detail?.layerInformation);
      const checked = detail?.checked === true;
      const selectionGroup = typeof detail?.selectionGroup === 'string' && detail.selectionGroup.length > 0
        ? detail.selectionGroup
        : null;
      const adapter = this.adapter;
      if (!adapter) return;
      if (checked) {
        const requestedLayerId = typeof layerInformation?.layer?.id === 'string' ? layerInformation.layer.id : null;
        if (!requestedLayerId) return;

        const success = await this.tryAddLayerRequest(adapter, { layerId: requestedLayerId }, undefined, new Set<string>(), selectionGroup ?? undefined);
        if (success) {
          this.dynamicLayerRequests.set(requestedLayerId, { request: { layerId: requestedLayerId } });
        } else {
          this.dispatchEvent(new CustomEvent('webmapx-addlayer-failed', {
            detail: { layerId: requestedLayerId },
            bubbles: true,
            composed: true
          }));
        }
      } else {
        // Remove the layer by id
        if (layerInformation) {
          this.dynamicLayerRequests.delete(layerInformation.layer.id);
          this.rememberSingleGroupInsertSlot(adapter, layerInformation.layer.id, selectionGroup ?? undefined);
          this.removeFromLogicalOrder(layerInformation.layer.id);
          this.logicalLayerRole.delete(layerInformation.layer.id);
          adapter.removeLogicalLayer(layerInformation.layer.id);
        }
      }
    }
  private surfaceObserver?: MutationObserver;
  private currentSurface: HTMLElement | null = null;
  private mapAccessibility: MapAccessibilityHandle | null = null;
  private adapterInstance: IMap | null = null;
  private adapterPromise: Promise<IMap | null> | null = null;
  private configInstance: AppConfig | null = null;
  private initialLayersPromise: Promise<void> | null = null;
  private toolManagerInstance: ToolManager | null = null;

  private upsertAndStyleSurface(): void {
    const surface = this.ensureMapViewElement();
    this.decorateMapSurface(surface);
    this.currentSurface = surface;
  }

  private ensureMapViewElement(): HTMLElement {
    const existing = this.mapElement;
    if (existing) {
      return existing;
    }

    const fallback = document.createElement('div');
    fallback.setAttribute('slot', MAP_VIEW_SLOT);
    fallback.classList.add('webmapx-map__auto-view');
    this.prepend(fallback);
    return fallback;
  }

  private decorateMapSurface(target: HTMLElement): void {
    target.classList.add(MAP_SURFACE_CLASS);
    if (!target.style.position) {
      target.style.position = 'absolute';
    }
    if (!target.style.top) {
      target.style.top = '0';
    }
    if (!target.style.right) {
      target.style.right = '0';
    }
    if (!target.style.bottom) {
      target.style.bottom = '0';
    }
    if (!target.style.left) {
      target.style.left = '0';
    }
    if (!target.style.width) {
      target.style.width = '100%';
    }
    if (!target.style.height) {
      target.style.height = '100%';
    }
    if (!target.style.background) {
      target.style.setProperty('background', 'var(--color-background-secondary, #f4f6f8)');
    }
  }

  private observeSurfaceChanges(): void {
    if (this.surfaceObserver) {
      return;
    }

    this.surfaceObserver = new MutationObserver(() => {
      const surface = this.mapElement;

      if (!surface) {
        this.upsertAndStyleSurface();
        return;
      }

      if (surface !== this.currentSurface) {
        this.decorateMapSurface(surface);
        this.currentSurface = surface;
      }
    });

    this.surfaceObserver.observe(this, { childList: true });
  }

  /** Returns the map instance owned by this map element. */
  public get adapter(): IMap | null {
    this.ensureAdapter();
    return this.adapterInstance;
  }

  /** Resolves once the map has been created (or null on failure). */
  public getAdapterAsync(): Promise<IMap | null> {
    this.ensureAdapter();
    return this.adapterPromise ?? Promise.resolve(this.adapterInstance);
  }

  /** Returns the element that should host the mapping library instance. */
  public get mapElement(): HTMLElement | null {
    return this.querySelector<HTMLElement>(`[slot="${MAP_VIEW_SLOT}"]`);
  }

  /** Returns the full configuration for this map. */
  public get config(): AppConfig | null {
    return this.configInstance;
  }

  /**
   * Layer requests added at runtime (dropped file, geoprocessing result, search result, ...),
   * in insertion order. Read-only copy; replaying these is how `saveState` carries runtime
   * layers across an engine switch and how the compare tool builds its frozen map.
   */
  public get runtimeLayerRequests(): ReadonlyArray<{ request: LayerRequest; fallback?: LayerRequest | string; options?: LayerInsertOptions }> {
    return [...this.dynamicLayerRequests.values()];
  }

  /**
   * Resolves once the layers a config brings with it (`state.activeLayers`, the permalink
   * and the session's runtime layers) have been added. Anything that has to act on the
   * finished stack — the compare tool replaying settings onto its frozen map — waits here;
   * without it the walk runs against an empty `mapLayers`.
   */
  public async whenLayersReady(): Promise<void> {
    await this.getAdapterAsync();
    await this.initialLayersPromise;
  }

  /** Returns the map section of the config. */
  public get mapConfig(): MapConfig | undefined {
    return this.configInstance?.map;
  }

  /** Returns runtime layer data from config. */
  public get layerDataConfig(): LayerDataConfig | undefined {
    return this.configInstance?.layerData ?? this.configInstance?.catalog;
  }

  /** Returns the catalog section of the config (legacy alias). */
  public get catalogConfig(): CatalogConfig | undefined {
    return this.configInstance?.catalog;
  }

  /**
   * Returns a layer as it now stands, config-shaped — the definition it was
   * added with, carrying whatever the user has since changed about it.
   *
   * A style edit reaches the engine and `store.mapLayers`, never the config the
   * layer came from, so a caller handing the layer on — a "copy config" button,
   * a config editor, an export — cannot read the config and be right. Reading
   * the store instead is the same merge every time (composite layers keep paint
   * per sublayer, a style edit may have *added* a label layer, a rename lives
   * on the store entry), which is why it is one method rather than each caller's
   * own guess at it.
   *
   * `visible` and `transparency` come back beside the layer rather than inside
   * it: they are map state, which the permalink already carries, not part of
   * what the layer is. Returns null for a layer this map does not have.
   */
  public getLayerDefinition(layerId: string): LayerDefinitionResult | null {
    const entry = this.adapterInstance?.store.getState().mapLayers?.[layerId] as
      Record<string, unknown> | undefined;
    return buildLayerDefinition(layerId, entry, this.findConfiguredLayer(layerId));
  }

  /**
   * The layer as it was declared, from the config or from the request that added
   * it at runtime. `layerData.layers` is an array in a config file and a record
   * keyed by id in a config built in code, so both are searched.
   */
  private findConfiguredLayer(layerId: string): Record<string, unknown> | undefined {
    const configured = this.layerDataConfig?.layers as unknown;
    if (Array.isArray(configured)) {
      const match = configured.find((layer) => (layer as Record<string, unknown>)?.id === layerId);
      if (match) return match as Record<string, unknown>;
    } else if (configured && typeof configured === 'object') {
      const match = (configured as Record<string, unknown>)[layerId];
      if (match && typeof match === 'object') return match as Record<string, unknown>;
    }

    for (const { request } of this.runtimeLayerRequests) {
      if (request?.id === layerId) return request as Record<string, unknown>;
      const layer = request?.layer as Record<string, unknown> | undefined;
      if (layer?.id === layerId) return layer;
    }
    return undefined;
  }

  /** Returns the tools section of the config. */
  public get toolsConfig(): ToolsConfig | undefined {
    return this.configInstance?.tools;
  }

  public async addLayerRequest(
    layerRequest: LayerRequest,
    fallbackLayer?: LayerRequest | string,
    options?: LayerInsertOptions,
  ): Promise<boolean> {
    const adapter = this.adapter;
    if (!adapter) {
      return false;
    }

    const beforeIds = new Set(Object.keys(adapter.store.getState().mapLayers ?? {}));
    const visitedLayerIds = new Set<string>();
    const primarySuccess = await this.tryAddLayerRequest(adapter, layerRequest, options, visitedLayerIds);
    if (primarySuccess) {
      const mapLayers = adapter.store.getState().mapLayers ?? {};
      // A request that names its own layer is filed under that name. Attributing by "which
      // ids are new since we started" is only safe while one add is in flight, and the draw
      // tool's are not: handing a drawn layer to the map adds `<id>-map` from inside the add
      // of `<id>`, so the outer call claimed the inner call's layer and the collection ended
      // up saying that the draw layer's request produces `<id>-map`. Anything replaying it —
      // an engine switch, the compare tool — then rebuilt the wrong layer.
      const declaredId = this.resolveRequestLayerId(layerRequest);
      if (declaredId && mapLayers[declaredId]) {
        this.dynamicLayerRequests.set(declaredId, { request: layerRequest, fallback: fallbackLayer, options });
        return true;
      }
      for (const id of Object.keys(mapLayers)) {
        if (!beforeIds.has(id)) {
          this.dynamicLayerRequests.set(id, { request: layerRequest, fallback: fallbackLayer, options });
        }
      }
      return true;
    }

    if (!fallbackLayer) {
      return false;
    }

    if (typeof fallbackLayer === 'string') {
      return this.tryAddLayerRequest(adapter, { layerId: fallbackLayer }, options, visitedLayerIds);
    }

    return this.tryAddLayerRequest(adapter, fallbackLayer, options, visitedLayerIds);
  }

  /** The layer id a request names for itself, if any: an inline layer spec carries `id`, a
   *  catalog reference carries `layerId`. */
  private resolveRequestLayerId(layerRequest: LayerRequest): string | null {
    const request = layerRequest as unknown as Record<string, unknown>;
    if (typeof request.id === 'string' && request.id.length > 0) return request.id;
    if (typeof request.layerId === 'string' && request.layerId.length > 0) return request.layerId;
    return null;
  }

  /**
   * Returns the ToolManager for this map instance.
   * Lazy-initialized on first access.
   */
  public get toolManager(): ToolManager {
    if (!this.toolManagerInstance) {
      this.toolManagerInstance = new ToolManager();

      // Set store for activeTool sync (if adapter is ready)
      if (this.adapterInstance?.store) {
        this.toolManagerInstance.setStore(this.adapterInstance.store);
      }

      // Forward tool events to map element
      this.toolManagerInstance.addEventListener('webmapx-tool-activated', (e) => {
        this.dispatchEvent(new CustomEvent('webmapx-tool-activated', {
          detail: (e as CustomEvent).detail,
          bubbles: true,
          composed: true
        }));
      });

      this.toolManagerInstance.addEventListener('webmapx-tool-deactivated', (e) => {
        this.dispatchEvent(new CustomEvent('webmapx-tool-deactivated', {
          detail: (e as CustomEvent).detail,
          bubbles: true,
          composed: true
        }));
      });
    }
    return this.toolManagerInstance;
  }

  /**
   * Sets the configuration for this map and notifies child components.
   * Dispatches a 'webmapx-config-ready' event that bubbles up.
   */
  public setConfig(config: AppConfig): void {
    this.configInstance = config;
    // The author's default style/theme; a viewer's own choice in settings still wins.
    setConfiguredAppearance(config.ui);
    this.initialStateLayersApplied = false;
    void this.applyCatalogToAdapter();
    this.dispatchEvent(new CustomEvent<ConfigReadyEventDetail>('webmapx-config-ready', {
      detail: { config, map: this },
      bubbles: true,
      composed: true,
    }));
  }

  private getScopedStorageKey(kind: 'adapter' | 'viewport'): string | null {
    return getMapScopedStorageKey(this.id, kind, `${location.pathname}${location.search}`);
  }

  /** Save full map state (viewport + dynamic layers + optional projection) to sessionStorage. */
  public saveState(extra?: { projection?: string }): void {
    if (!this.id) return;
    const viewport = this.adapter?.getViewportState();
    const layers = [...this.dynamicLayerRequests.values()];
    saveMapState(this.id, `${location.pathname}${location.search}`, {
      ...(viewport ? { viewport } : {}),
      ...(layers.length > 0 ? { layers } : {}),
      ...(extra?.projection ? { projection: extra.projection } : {}),
    });
  }

  /** Set projection. If engine doesn't support it at runtime, save state and reload. */
  public setProjection(projection: string): void {
    if (!this.adapter) return;
    const success = this.adapter.setProjection(projection);
    if (!success) {
      this.saveState({ projection });
      window.location.reload();
    }
  }

  private async restoreState(): Promise<void> {
    if (!this.id) return;
    const state = consumeMapState(this.id, `${location.pathname}${location.search}`);
    if (!state) return;
    for (const entry of state.layers ?? []) {
      await this.addLayerRequest(
        entry.request as LayerRequest,
        entry.fallback as LayerRequest | string | undefined,
        entry.options as LayerInsertOptions | undefined,
      );
    }
  }

  private getSavedAdapterPreference(): string | null {
    const key = this.getScopedStorageKey('adapter');
    if (!key) {
      return null;
    }

    return localStorage.getItem(key);
  }

  private resolveRequestedAdapter(): string {
    return resolveAdapterSelection({
      explicitAdapter: this.getAttribute(MAP_ADAPTER_ATTRIBUTE) ?? this.getAttribute('type'),
      savedAdapter: this.getSavedAdapterPreference(),
      configuredAdapter: this.mapConfig?.type ?? null,
      defaultAdapter: DEFAULT_ADAPTER_NAME,
    });
  }

  private ensureAdapter(): void {
    if (this.adapterInstance) {
      return;
    }
    if (this.adapterPromise) {
      return;
    }

    const requestedAdapter = this.resolveRequestedAdapter();

    this.adapterPromise = (async () => {
      const adapter = await createMapAdapter(requestedAdapter);
      if (!adapter) {
        console.error(`[webmapx-map] No adapter available for "${requestedAdapter}".`);
        return null;
      }

      this.adapterInstance = adapter;
      this.activeAdapterName = requestedAdapter;

      // If ToolManager was already created, give it the store
      if (this.toolManagerInstance && adapter.store) {
        this.toolManagerInstance.setStore(adapter.store);
      }

      void this.applyCatalogToAdapter();
      this.attachMapAccessibility(adapter);

      this.dispatchEvent(new CustomEvent('webmapx-map-ready', {
        detail: { adapter: this.adapterInstance, map: this },
        bubbles: true,
        composed: true
      }));

      return adapter;
    })();
  }

  /**
   * Names the map and makes it keyboard-reachable on every engine (see
   * `internal/map-accessibility`). Inspected again once the engine has drawn,
   * because only then does its own DOM — a labelled canvas, a focusable
   * container — exist to be found.
   */
  private attachMapAccessibility(adapter: IMap): void {
    this.mapAccessibility?.dispose();
    const surface = this.currentSurface ?? this.ensureMapViewElement();
    this.mapAccessibility = setupMapAccessibility(surface, adapter, () => this.accessibleMapLabel());
    if (adapter.store.getState().mapLoaded) {
      this.mapAccessibility.refresh();
      return;
    }
    const unsubscribe = adapter.store.subscribe((state) => {
      if (!state.mapLoaded) return;
      unsubscribe();
      this.mapAccessibility?.refresh();
    });
  }

  /** The config's `map.label`, so two maps on a page are told apart by name. */
  private accessibleMapLabel(): string {
    const label = this.mapConfig?.label?.trim() || 'Map';
    // The frozen half of a comparison is a second map of the same config; give
    // it a name of its own rather than a second landmark with the same one.
    return this.getAttribute('data-webmapx-role') === 'compare-reference' ? `${label} (before)` : label;
  }

  private async applyCatalogToAdapter(): Promise<void> {
    const adapter = this.adapterInstance;
    const layerData = this.layerDataConfig;
    if (!adapter || !layerData) {
      return;
    }

    if (layerData.attributeMetadata && Object.keys(layerData.attributeMetadata).length > 0) {
      adapter.store.dispatch({ attributeMetadata: layerData.attributeMetadata }, 'INIT');
    }

    if (!this.initialStateLayersApplied) {
      this.initialStateLayersApplied = true;
      this.initialLayersPromise = this.applyInitialStateLayers(adapter, layerData);
      void this.initialLayersPromise;
    }
  }

  private collectInitialActiveLayerRefs(): string[] {
    const permalinkState = getPermalinkStateForIndex(getMapDomIndex(this));
    if (permalinkState?.l?.length) return permalinkState.l;

    const activeLayers = this.configInstance?.state?.activeLayers;
    if (!activeLayers) {
      const layers = this.configInstance?.layerData?.layers ?? [];
      return layers
        .map((layer) => (typeof layer?.id === 'string' ? layer.id : null))
        .filter((id): id is string => id !== null);
    }
    const refs: string[] = [];

    for (const entry of activeLayers) {
      if (typeof entry === 'string') {
        refs.push(entry);
        continue;
      }

      if (!entry || typeof entry !== 'object') {
        continue;
      }

      const activeEntry = entry as ActiveLayerStateObject;
      const ref = typeof activeEntry.ref === 'string'
        ? activeEntry.ref
        : (typeof activeEntry.layerId === 'string' ? activeEntry.layerId : null);
      // A hidden entry is still loaded: it belongs in the legend with its eye closed,
      // ready to switch on (collectInitialHiddenLayerRefs hides it once added).
      if (ref) {
        refs.push(ref);
      }
    }

    return Array.from(new Set(refs));
  }

  /** Config `activeLayers` entries with `visible: false`. A permalink carries its own (`h`). */
  private collectInitialHiddenLayerRefs(): Set<string> {
    const hidden = new Set<string>();
    if (getPermalinkStateForIndex(getMapDomIndex(this))?.l?.length) return hidden;
    for (const entry of this.configInstance?.state?.activeLayers ?? []) {
      if (!entry || typeof entry !== 'object') continue;
      const activeEntry = entry as ActiveLayerStateObject;
      const ref = typeof activeEntry.ref === 'string'
        ? activeEntry.ref
        : (typeof activeEntry.layerId === 'string' ? activeEntry.layerId : null);
      if (ref && activeEntry.visible === false) hidden.add(ref);
    }
    return hidden;
  }

  private getBackgroundSeedLayerId(): string | null {
    // The seed is the first layer actually showing, as before hidden entries were loaded.
    const hidden = this.collectInitialHiddenLayerRefs();
    return this.collectInitialActiveLayerRefs().find(ref => !hidden.has(ref)) ?? null;
  }

  private collectSingleSelectionGroupByLayerId(): Map<string, string> {
    const index = new Map<string, string>();
    const layers = this.layerDataConfig?.layers;
    if (!Array.isArray(layers)) {
      return index;
    }

    for (const layer of layers) {
      const metadata = this.getLayerMetadata(layer);
      const explicitKey =
        (typeof layer.singleGroup === 'string' ? layer.singleGroup : null)
        ?? (typeof metadata?.singleSelectionGroupKey === 'string' ? metadata.singleSelectionGroupKey : null)
        ?? (typeof metadata?.selectionGroup === 'string' ? metadata.selectionGroup : null)
        ?? (typeof metadata?.['webmapx:selectionGroup'] === 'string' ? metadata['webmapx:selectionGroup'] : null);

      if (explicitKey && explicitKey.length > 0) {
        index.set(layer.id, explicitKey);
      }
    }

    return index;
  }

  private getSingleSelectionGroupKeyForLayer(layerId: string, preferredGroupKey?: string): string | null {
    if (typeof preferredGroupKey === 'string' && preferredGroupKey.length > 0) {
      return preferredGroupKey;
    }

    return this.collectSingleSelectionGroupByLayerId().get(layerId) ?? null;
  }

  private insertIntoLogicalOrder(layerId: string, options?: LayerInsertOptions): void {
    this.logicalLayerOrder = this.logicalLayerOrder.filter((id) => id !== layerId);
    if (options?.beforeLayerId) {
      const index = this.logicalLayerOrder.indexOf(options.beforeLayerId);
      if (index >= 0) {
        this.logicalLayerOrder.splice(index, 0, layerId);
        return;
      }
    }
    this.logicalLayerOrder.push(layerId);
  }

  private removeFromLogicalOrder(layerId: string): void {
    this.logicalLayerOrder = this.logicalLayerOrder.filter((id) => id !== layerId);
  }

  /** Bottom-to-top layer order from the store — the source of truth for positioning.
   *  `logicalLayerOrder` only tracks add/remove and goes stale after legend
   *  drag-reorders (adapter.moveLayer syncs the store, not this component). */
  private currentLayerOrder(): string[] {
    const mapLayers = this.adapterInstance?.store.getState().mapLayers;
    return mapLayers ? Object.keys(mapLayers) : this.logicalLayerOrder;
  }

  private computeInsertOptionsForLayer(legendRole: LegendRole, explicitOptions?: LayerInsertOptions): LayerInsertOptions | undefined {
    if (explicitOptions?.beforeLayerId || explicitOptions?.afterLayerId) {
      return explicitOptions;
    }
    if (legendRole === 'background') {
      const mapLayers = this.adapterInstance?.store.getState().mapLayers ?? {};
      const firstOverlayId = this.currentLayerOrder().find((id) => {
        const role = (mapLayers[id] as { legendRole?: string } | undefined)?.legendRole
          ?? this.logicalLayerRole.get(id) ?? 'overlay';
        return role !== 'background';
      });
      return firstOverlayId ? { beforeLayerId: firstOverlayId } : undefined;
    }
    return undefined;
  }

  private rememberSingleGroupInsertSlot(adapter: IMap, layerId: string, preferredGroupKey?: string): void {
    const groupKey = this.getSingleSelectionGroupKeyForLayer(layerId, preferredGroupKey);
    if (!groupKey) {
      return;
    }

    const mapLayers = adapter.store.getState().mapLayers as Record<string, unknown> | undefined;
    rememberSingleGroupInsertSlotForGroup(
      groupKey,
      layerId,
      mapLayers ? Object.keys(mapLayers) : this.logicalLayerOrder,
      mapLayers,
      this.singleGroupInsertSlotByGroup,
      this.singleGroupLegendRoleByGroup,
    );
  }

  private resolveSingleGroupInsertionOptions(
    layerId: string,
    baseOptions?: LayerInsertOptions,
    preferredGroupKey?: string,
  ): LayerInsertOptions | undefined {
    const groupKey = this.getSingleSelectionGroupKeyForLayer(layerId, preferredGroupKey);
    if (!groupKey) {
      return baseOptions;
    }

    return resolveSingleGroupInsertionOptionsForGroup(
      groupKey,
      this.currentLayerOrder(),
      baseOptions,
      this.singleGroupInsertSlotByGroup,
    );
  }

  private resolveCatalogLegendRole(layerId: string, layer: AnyLayerConfig, preferredGroupKey?: string): LegendRole {
    const metadata = this.getLayerMetadata(layer);
    const resolvedGroupKey = this.getSingleSelectionGroupKeyForLayer(layerId, preferredGroupKey) ?? undefined;

    return resolveLegendRoleForLayer(
      layerId,
      metadata,
      resolvedGroupKey,
      this.singleGroupLegendRoleByGroup,
      this.getBackgroundSeedLayerId(),
      this.collectSingleSelectionGroupByLayerId(),
    );
  }


  private getConfiguredLayerInformation(layerId: string): LayerInformation | null {
    const layerData = this.layerDataConfig;
    if (!layerData) return null;

    const layer = layerData.layers?.find((entry) => entry.id === layerId) ?? this.portolanNodeLayer(layerId);
    if (!layer) return null;

    return { layer };
  }

  /**
   * The layer behind an id the tree gave a collection of a `portolan` node: the collection's
   * own address, `portolan://<collection.json>`. That makes a permalink or a saved start state
   * restorable without reading the catalog. Only for a collection a node of this configuration
   * offers: a link must not be able to put any layer of the web on somebody's map.
   */
  private portolanNodeLayer(layerId: string): AnyLayerConfig | null {
    const target = portolanTarget(layerId);
    if (!target) return null;
    const offered = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.some(offered);
      const record = this.toRecord(value);
      if (!record) return false;
      if (record.type === 'portolan' && typeof record.url === 'string') {
        return nodeOffers(record as Parameters<typeof nodeOffers>[0], target.collectionUrl);
      }
      return Object.values(record).some((v) => typeof v === 'object' && offered(v));
    };
    return offered(this.config?.tools) ? ({ id: layerId, type: 'style', url: layerId } as AnyLayerConfig) : null;
  }

  private resolveResourceUrl(value: string, baseUrl: string): string {
    try {
      const resolved = new URL(value, baseUrl).toString();
      // Keep tile-template placeholders intact; URL serialization encodes `{`/`}` to `%7B`/`%7D`.
      return resolved
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}');
    } catch {
      return value;
    }
  }

  private resolveStyleBackedSource(sourceId: string, scopedSourceId: string, sourceDef: Record<string, unknown>, styleUrl: string): any | null {
    const type = sourceDef.type;
    if (type !== 'vector' && type !== 'raster' && type !== 'geojson') {
      return null;
    }

    if (type === 'vector') {
      const rawUrl = typeof sourceDef.url === 'string' ? sourceDef.url : null;
      const rawTiles = Array.isArray(sourceDef.tiles)
        ? sourceDef.tiles.filter((entry): entry is string => typeof entry === 'string')
        : [];
      const attribution = typeof sourceDef.attribution === 'string' ? sourceDef.attribution : undefined;
      const minzoom = typeof sourceDef.minzoom === 'number' ? sourceDef.minzoom : undefined;
      const maxzoom = typeof sourceDef.maxzoom === 'number' ? sourceDef.maxzoom : undefined;
      if (!rawUrl && rawTiles.length === 0) return null;
      return {
        id: scopedSourceId,
        type: 'vector',
        ...(rawUrl ? { url: this.resolveResourceUrl(rawUrl, styleUrl) } : {}),
        ...(rawTiles.length > 0 ? { tiles: rawTiles.map((tile) => this.resolveResourceUrl(tile, styleUrl)) } : {}),
        ...(minzoom !== undefined ? { minzoom } : {}),
        ...(maxzoom !== undefined ? { maxzoom } : {}),
        ...(attribution ? { attribution } : {}),
      };
    }

    if (type === 'raster') {
      const rawTiles = Array.isArray(sourceDef.tiles) ? sourceDef.tiles.filter((entry): entry is string => typeof entry === 'string') : [];
      const attribution = typeof sourceDef.attribution === 'string' ? sourceDef.attribution : undefined;
      if (rawTiles.length === 0) return null;
      return {
        id: scopedSourceId,
        type: 'raster',
        service: 'xyz',
        url: rawTiles.map((tile) => this.resolveResourceUrl(tile, styleUrl)),
        tileSize: typeof sourceDef.tileSize === 'number' ? sourceDef.tileSize : undefined,
        minzoom: typeof sourceDef.minzoom === 'number' ? sourceDef.minzoom : undefined,
        maxzoom: typeof sourceDef.maxzoom === 'number' ? sourceDef.maxzoom : undefined,
        ...(attribution ? { attribution } : {}),
      };
    }

    const rawData = sourceDef.data;
    const attribution = typeof sourceDef.attribution === 'string' ? sourceDef.attribution : undefined;
    if (typeof rawData !== 'string') {
      return null;
    }
    return {
      id: scopedSourceId,
      type: 'geojson',
      data: this.resolveResourceUrl(rawData, styleUrl),
      ...(attribution ? { attribution } : {}),
    };
  }

  private async expandStyleBackedLayer(layer: AnyLayerConfig): Promise<LayerInformation | null> {
    const composite = layer.type === 'style' ? (layer as CompositeStyleLayerConfig) : null;
    const styleUrl = composite?.url ?? null;
    const layerId = layer.id;
    const scopedPrefix = `style:${layerId}:`;
    const cacheKey = `${layerId}::${styleUrl ?? ''}`;
    if (!styleUrl) {
      return null;
    }

    const cached = this.styleLayerCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const promise = (async () => {
      try {
        // `portolan://<collection.json>[#style-key]`: the publisher's style of a
        // Portolan collection, bound to the collection's current data.
        const portolan = portolanTarget(styleUrl);
        if (portolan) {
          this.layerFailures.delete(layerId);
          const { collection } = await loadPortolanCollection(portolan.collectionUrl);
          return await this.expandPortolanCollection(layer, collection, portolan.collectionUrl, scopedPrefix, portolan.styleKey);
        }

        const response = await fetch(styleUrl);
        if (!response.ok) {
          return null;
        }

        const styleDoc = this.toRecord(await response.json());
        // A collection is not a style: say how to ask for its style instead of
        // drawing nothing in silence.
        if (isStacCollection(styleDoc)) {
          console.warn(`[webmapx-map] ${styleUrl} is a Portolan/STAC collection, not a style; use "portolan://${styleUrl}" to draw it in its publisher's style.`);
          return null;
        }
        return this.buildExpandedStyleLayer(layer, styleDoc, styleUrl, scopedPrefix);
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        this.layerFailures.set(layerId, `could not be read (${/HTTP \d+/.exec(why)?.[0] ?? 'no answer'})`);
        return null;
      }
    })();

    this.styleLayerCache.set(cacheKey, promise);
    // A style document that could not be read is a fact about this moment, not
    // about the layer: the server was slow, the dev server was restarting, the
    // network blinked. Remembering it made one hiccup permanent — the catalog
    // reported the layer as "unsupported for current engine" (an expansion that
    // answers null is indistinguishable from an engine that cannot draw it) and
    // kept saying so for the rest of the session, however many times the user
    // tried. Only a document that was actually read is worth keeping.
    void promise.then((expanded) => {
      if (!expanded && this.styleLayerCache.get(cacheKey) === promise) {
        this.styleLayerCache.delete(cacheKey);
      }
    });
    return promise;
  }

  /**
   * The three shapes a style document arrives in, as one shape.
   *
   * A plain MapLibre style has `sources` and `layers` at the top. An EduGIS
   * *fragment* carries both under `source`. And an EduGIS **layer document** is
   * a single GL layer — `{ id, type, source: {…}, source-layer, paint }` — where
   * `source` is the source definition itself rather than a container.
   *
   * The third was read as the second: `source` is an object either way, so the
   * whole document collapsed to a source definition with no `layers`, and the
   * expansion answered null. The catalog then called the layer "unsupported for
   * current engine" — four such layers in nl.json, every one of them a vector
   * source MapLibre draws without complaint. Telling the two apart is what
   * `source` *holds*: a container names layers, a source names a type.
   */
  private normalizeStyleDocument(styleDoc: Record<string, unknown> | null): Record<string, unknown> | null {
    if (!styleDoc || styleDoc.sources || styleDoc.layers) return styleDoc;
    const source = this.toRecord(styleDoc.source);
    if (!source) return styleDoc;
    if (source.sources || source.layers) return source;

    // One layer with its source inline. The key is the layer's own id, which
    // `buildExpandedStyleLayer` scopes like any other local source key.
    if (typeof styleDoc.type !== 'string' || typeof source.type !== 'string') return styleDoc;
    const key = typeof styleDoc.id === 'string' && styleDoc.id.length > 0 ? styleDoc.id : 'source';
    return {
      sources: { [key]: source },
      layers: [{ ...styleDoc, source: key }],
    };
  }

  private buildExpandedStyleLayer(
    layer: AnyLayerConfig,
    styleDoc: Record<string, unknown> | null,
    styleUrl: string | null,
    scopedPrefix?: string,
  ): LayerInformation | null {
    // Support edugis fragment format: {source: {sources, layers}} instead of top-level sources/layers
    const styleDocNorm = this.normalizeStyleDocument(styleDoc);
    const styleSources = this.toRecord(styleDocNorm?.sources);
    const styleLayers = Array.isArray(styleDocNorm?.layers)
      ? styleDocNorm.layers.map((entry) => this.toRecord(entry)).filter((entry): entry is Record<string, unknown> => !!entry)
      : [];
    if (!styleSources || styleLayers.length === 0) {
      return null;
    }

    const effectivePrefix = scopedPrefix ?? `style:${layer.id}:`;
    const supportedLayerTypes = new Set(['background', 'fill', 'line', 'circle', 'symbol', 'raster', 'fill-extrusion', 'hillshade']);
    const sourceAlias = new Map<string, string>();
    const normalizedLayers: SubLayerSpec[] = styleLayers
      .filter((entry) => typeof entry.type === 'string' && supportedLayerTypes.has(entry.type))
      .map((entry) => {
        const mappedSource = typeof entry.source === 'string'
          ? `${effectivePrefix}${entry.source}`
          : undefined;
        if (typeof entry.source === 'string' && mappedSource) {
          sourceAlias.set(entry.source, mappedSource);
        }
        const label = metadataLabel(this.getLayerMetadata(entry as { metadata?: Record<string, unknown> }));
        return {
          id: typeof entry.id === 'string' ? `style:${entry.id}` : undefined,
          type: entry.type as string,
          source: mappedSource,
          'source-layer': (entry['source-layer'] ?? entry.sourceLayer) as string | undefined,
          minzoom: (entry.minzoom ?? entry.minZoom) as number | undefined,
          maxzoom: (entry.maxzoom ?? entry.maxZoom) as number | undefined,
          paint: entry.paint as Record<string, unknown> | undefined,
          layout: entry.layout as Record<string, unknown> | undefined,
          filter: entry.filter as unknown[] | undefined,
          // The layer's own name, for the legend.
          ...(label ? { metadata: { label } } : {}),
        };
      });

    const requiredSourceIds = new Set<string>(
      normalizedLayers
        .map((entry) => entry.source)
        .filter((sourceId: unknown): sourceId is string => typeof sourceId === 'string' && sourceId.length > 0)
    );

    // Build inline sources record (keyed by scoped id)
    const inlineSources: Record<string, unknown> = {};
    for (const [originalSourceId, scopedSourceId] of sourceAlias.entries()) {
      if (!requiredSourceIds.has(scopedSourceId)) continue;
      const styleSource = this.toRecord(styleSources[originalSourceId]);
      if (!styleSource) continue;
      const normalizedSource = styleUrl
        ? this.resolveStyleBackedSource(originalSourceId, scopedSourceId, styleSource, styleUrl)
        : this.resolveInlineStyleSource(scopedSourceId, styleSource);
      if (normalizedSource) {
        inlineSources[scopedSourceId] = { ...normalizedSource };
      }
    }

    const inlineSourceIds = new Set(Object.keys(inlineSources));
    const filteredLayers = normalizedLayers.filter((entry) => !entry.source || inlineSourceIds.has(entry.source));
    // A `background` layer paints a flat colour and has nothing behind it, so a
    // style document may legitimately carry no sources at all — which is what
    // an EduGIS "achtergrondkleur" fragment is. Requiring one rejected the
    // whole layer, and the rejection then read as "unsupported for current
    // engine" in the catalog while `addLayerRequest` simply answered false.
    if (filteredLayers.length === 0) {
      return null;
    }

    const expandedLayer: CompositeStyleLayerConfig = {
      id: layer.id,
      type: 'style',
      title: layer.title,
      singleGroup: layer.singleGroup,
      fallbackLayerId: layer.fallbackLayerId,
      minzoom: layer.minzoom,
      maxzoom: layer.maxzoom,
      metadata: {
        ...(this.getLayerMetadata(layer) ?? {}),
        styleUrl: styleUrl ?? undefined,
        styleSpriteUrl: typeof styleDoc?.sprite === 'string' && styleUrl
          ? this.resolveResourceUrl(styleDoc.sprite, styleUrl)
          : (typeof styleDoc?.sprite === 'string' ? styleDoc.sprite : undefined),
        styleGlyphsUrl: typeof styleDoc?.glyphs === 'string' && styleUrl
          ? this.resolveResourceUrl(styleDoc.glyphs, styleUrl)
          : (typeof styleDoc?.glyphs === 'string' ? styleDoc.glyphs : undefined),
      },
      sources: inlineSources,
      layers: filteredLayers,
    };

    return { layer: expandedLayer };
  }

  private resolveInlineStyleSource(scopedSourceId: string, sourceDef: Record<string, unknown>): SourceConfig | null {
    const type = sourceDef.type;
    // An elevation model or image in one file: its protocol answers where the tiles are.
    if ((type === 'raster' || type === 'raster-dem') && archiveProtocolOf(sourceDef.url)) {
      const { type: _type, ...rest } = sourceDef;
      return { ...rest, id: scopedSourceId, type, ...(type === 'raster' ? { service: 'xyz' } : {}) } as unknown as SourceConfig;
    }
    if (type !== 'vector' && type !== 'raster' && type !== 'geojson') {
      return null;
    }

    if (type === 'vector') {
      const rawUrl = typeof sourceDef.url === 'string' ? sourceDef.url : null;
      const rawTiles = Array.isArray(sourceDef.tiles)
        ? sourceDef.tiles.filter((entry): entry is string => typeof entry === 'string')
        : [];
      if (!rawUrl && rawTiles.length === 0) {
        return null;
      }

      if (!rawUrl && rawTiles.length === 0) return null;
      return {
        id: scopedSourceId,
        type: 'vector' as const,
        url: rawUrl ?? rawTiles[0] ?? '',
        ...(rawTiles.length > 0 ? { tiles: rawTiles } : {}),
        ...(typeof sourceDef.minzoom === 'number' ? { minzoom: sourceDef.minzoom } : {}),
        ...(typeof sourceDef.maxzoom === 'number' ? { maxzoom: sourceDef.maxzoom } : {}),
        ...(typeof sourceDef.attribution === 'string' ? { attribution: sourceDef.attribution } : {}),
      };
    }

    if (type === 'raster') {
      const rawTiles = Array.isArray(sourceDef.tiles)
        ? sourceDef.tiles.filter((entry): entry is string => typeof entry === 'string')
        : [];
      if (rawTiles.length === 0) {
        return null;
      }

      return {
        id: scopedSourceId,
        type: 'raster',
        service: 'xyz',
        url: rawTiles,
        ...(typeof sourceDef.tileSize === 'number' ? { tileSize: sourceDef.tileSize } : {}),
        ...(typeof sourceDef.minzoom === 'number' ? { minzoom: sourceDef.minzoom } : {}),
        ...(typeof sourceDef.maxzoom === 'number' ? { maxzoom: sourceDef.maxzoom } : {}),
        ...(typeof sourceDef.attribution === 'string' ? { attribution: sourceDef.attribution } : {}),
      };
    }

    const rawData = sourceDef.data;
    if (typeof rawData !== 'string') {
      return null;
    }

    return {
      id: scopedSourceId,
      type: 'geojson',
      data: rawData,
      ...(typeof sourceDef.attribution === 'string' ? { attribution: sourceDef.attribution } : {}),
    };
  }

  private async getLayerInformation(layerId: string): Promise<LayerInformation | null> {
    const baseLayerInformation = this.getConfiguredLayerInformation(layerId);
    if (!baseLayerInformation) {
      return null;
    }

    if (!this.isStyleBackedLayer(baseLayerInformation.layer)) {
      return baseLayerInformation;
    }

    return this.expandStyleBackedLayer(baseLayerInformation.layer);
  }

  private resolveCatalogLayerIdFromAddLayerDetail(detail: Record<string, unknown>): string | null {
    const candidates = [detail.catalogLayerId, detail.layerId, detail.ref];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && this.getConfiguredLayerInformation(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * A Portolan collection (docs/adr/0001-portolan-catalogs.md) as a composite layer: its
   * default style, bound to the collection's own PMTiles — or, for a small collection
   * without them, its GeoParquet. Nothing here is engine-specific; the result is an ordinary
   * style layer with its sources inline, and `canDrawSource` decides as for any other.
   */
  private async expandPortolanCollection(
    layer: AnyLayerConfig,
    collection: Record<string, unknown>,
    collectionUrl: string,
    scopedPrefix: string,
    styleKey?: string,
  ): Promise<LayerInformation | null> {
    const info = readPortolanCollection(collection, collectionUrl);
    const refuse = (reason: string): null => {
      console.warn(`[webmapx-map] Portolan collection ${collectionUrl} cannot be drawn: ${reason}`);
      this.layerFailures.set(layer.id, reason);
      return null;
    };
    if (info.renderPath === 'none') return refuse(info.notDrawable ?? 'unknown reason');
    if (info.mosaic) {
      const drawn = await this.expandPortolanMosaic(layer, info, scopedPrefix);
      if (typeof drawn !== 'string') return drawn;
      if (info.renderPath === 'mosaic') return refuse(drawn);
      console.warn(`[webmapx-map] ${collectionUrl}: drawing the outlines of the map sheets only: ${drawn}`);
    }
    if (info.renderPath === 'raster') return this.expandPortolanRaster(layer, info, scopedPrefix, styleKey, refuse);

    // A named style (`#style-key`) when the config asks for one, else the default.
    const named = styleKey ? info.styles.find((style) => style.key === styleKey) : undefined;
    if (styleKey && !named) {
      console.warn(`[webmapx-map] ${collectionUrl} has no style "${styleKey}" (it has: ${info.styles.map((style) => style.key).join(', ') || 'none'}); using its default.`);
    }
    const chosen = named ?? info.styles[0];
    let styleDoc: Record<string, unknown> | null = null;
    if (chosen) {
      try {
        const response = await fetch(chosen.href);
        const doc = response.ok ? this.toRecord(await response.json()) : null;
        styleDoc = doc ? bindStyleToCollection(doc, chosen.href, info) : null;
      } catch {
        styleDoc = null;
      }
      if (!styleDoc) {
        console.warn(`[webmapx-map] Style "${chosen.title}" of ${collectionUrl} could not be read; drawing the collection unstyled.`);
      }
    }
    styleDoc ??= fallbackStyle(info);
    if (!styleDoc) return null;

    const configured = this.getLayerMetadata(layer) ?? {};
    const withCollectionMetadata = {
      ...layer,
      title: layer.title ?? info.title,
      // What the config says about the layer outranks what the collection says.
      metadata: { ...portolanLayerMetadata(info, chosen), ...configured },
    } as AnyLayerConfig;
    // Sources are already absolute, so no style URL to resolve them against.
    return this.buildExpandedStyleLayer(withCollectionMetadata, styleDoc, null, scopedPrefix);
  }

  /** Map sheets (one COG per item) as one layer, or why that cannot be. */
  private async expandPortolanMosaic(
    layer: AnyLayerConfig,
    info: ReturnType<typeof readPortolanCollection>,
    scopedPrefix: string,
  ): Promise<LayerInformation | string> {
    const source = mosaicSource(info) as unknown as SourceConfig;
    if (!this.isSourceSupportedByActiveEngine(source)) return 'raster map sheets; this map cannot draw them';
    try {
      const { openMosaic } = await import('../map/cog/mosaic');
      const { openCog } = await import('../map/cog/cog-file');
      const { isKnownCrs } = await import('../map/cog/cog-crs');
      const mosaic = await openMosaic(info.mosaic!.list, info.mosaic!.asset);
      const { crs } = await openCog(mosaic.sheets[0].url);
      if (crs && !isKnownCrs(crs)) return `raster in ${crs}, which this map cannot draw`;
      const styleDoc = mosaicStyle(info, mosaic.switchZoom);
      const expanded = styleDoc && this.buildExpandedStyleLayer({
        ...layer,
        title: layer.title ?? info.title,
        metadata: { ...portolanLayerMetadata(info), ...(this.getLayerMetadata(layer) ?? {}) },
      } as AnyLayerConfig, styleDoc, null, scopedPrefix);
      return expanded || 'no drawable asset';
    } catch (error) {
      return `the map sheets could not be read (${(error as Error).message})`;
    }
  }

  /** A raster collection: its COG in the colours the collection names, or why this map cannot draw it. */
  private async expandPortolanRaster(
    layer: AnyLayerConfig,
    info: ReturnType<typeof readPortolanCollection>,
    scopedPrefix: string,
    styleKey: string | undefined,
    refuse: (reason: string) => null,
  ): Promise<LayerInformation | null> {
    if (info.raster && info.data && !info.raster.crs) {
      // Not declared: the file knows. An engine that cannot draw its CRS would show nothing and say nothing.
      const { openCog } = await import('../map/cog/cog-file');
      const crs = (await openCog(info.data.href)).crs;
      if (!crs) return refuse('raster without a known projection');
      info.raster.crs = crs;
    }
    const styleDoc = rasterStyle(info, styleKey);
    if (!styleDoc) return refuse('no drawable asset');
    const source = Object.values(styleDoc.sources as Record<string, Record<string, unknown>>)[0] as unknown as SourceConfig;
    if (!this.isSourceSupportedByActiveEngine(source)) {
      const { crs, ...elsewhere } = source as SourceConfig & { crs?: string };
      return refuse(crs && this.isSourceSupportedByActiveEngine(elsewhere as SourceConfig)
        ? `raster in ${crs}, which this map cannot draw`
        : 'raster; this map cannot draw it');
    }
    return this.buildExpandedStyleLayer({
      ...layer,
      title: layer.title ?? info.title,
      metadata: { ...portolanLayerMetadata(info, chosenRender(info, styleKey)), ...(this.getLayerMetadata(layer) ?? {}) },
    } as AnyLayerConfig, styleDoc, null, scopedPrefix);
  }

  /**
   * Why a layer could not be put on the map, in words for the user; undefined when it could, or
   * when nothing more is known than that this engine does not draw it.
   */
  public getLayerFailure(layerId: string): string | undefined {
    return this.layerFailures.get(layerId);
  }

  private isStyleRequest(detail: Record<string, unknown>): boolean {
    const inlineStyle = this.toRecord(detail.style);
    if (inlineStyle) {
      return true;
    }

    if (typeof detail.styleUrl === 'string' && detail.styleUrl.length > 0) {
      return true;
    }

    return false;
  }

  private resolveStyleUrlFromRequest(detail: Record<string, unknown>): string | null {
    if (typeof detail.styleUrl === 'string' && detail.styleUrl.length > 0) {
      return detail.styleUrl;
    }
    return null;
  }

  private resolveFallbackFromRequest(detail: Record<string, unknown>): Record<string, unknown> | string | undefined {
    const fallbackLayer = this.toRecord(detail.fallbackLayer);
    if (fallbackLayer) {
      return fallbackLayer;
    }

    const fallbackCandidates = [detail.fallbackLayerId, detail.fallbackRef, detail.fallback];
    for (const candidate of fallbackCandidates) {
      if (typeof candidate === 'string' && candidate.length > 0) {
        return candidate;
      }
    }

    return undefined;
  }

  /** Adds a layer, counted as pending for as long as that takes. */
  private tryAddLayerRequest(
    adapter: IMap,
    layerRequest: LayerRequest,
    options?: LayerInsertOptions,
    visitedLayerIds = new Set<string>(),
    preferredGroupKey?: string,
  ): Promise<boolean> {
    return whileLayerPending(adapter.store, () => this.addRequestedLayer(adapter, layerRequest, options, visitedLayerIds, preferredGroupKey));
  }

  private async addRequestedLayer(
    adapter: IMap,
    layerRequest: LayerRequest,
    options?: LayerInsertOptions,
    visitedLayerIds = new Set<string>(),
    preferredGroupKey?: string,
  ): Promise<boolean> {
    const catalogLayerId = this.resolveCatalogLayerIdFromAddLayerDetail(layerRequest);
    if (catalogLayerId) {
      if (visitedLayerIds.has(catalogLayerId)) {
        return false;
      }
      visitedLayerIds.add(catalogLayerId);

      const baseLayerInformation = this.getConfiguredLayerInformation(catalogLayerId);
      if (!baseLayerInformation) {
        return false;
      }

      const styleBacked = this.isStyleBackedLayer(baseLayerInformation.layer);
      const layerInformation = styleBacked
        ? await this.expandStyleBackedLayer(baseLayerInformation.layer)
        : baseLayerInformation;

      // Every catalog layer is asked whether this engine can draw it, not only a
      // style-backed one: the same rule `isCatalogLayerSupported` applies to what
      // the catalog offers. Without it a layer requested by id — by a tool, a
      // story, a permalink — went through regardless, and on OpenLayers a
      // `pmtiles://` source came up empty and filled the console with fetch
      // errors, while the sea level tool took it for the layer it asked for.
      const supportedEngines = layerInformation?.layer.metadata?.supportedEngines;
      const drawable = !!layerInformation && (supportedEngines
        ? supportedEngines.includes(this.activeAdapterName as any)
        : !this.hasUnsupportedStyleComponents(layerInformation));
      if (layerInformation && drawable) {
        const singleSelectionGroupKey = this.getSingleSelectionGroupKeyForLayer(catalogLayerId, preferredGroupKey);

        // Enforce single-group exclusivity: remove any active layers in the same group before adding.
        if (singleSelectionGroupKey) {
          const groupIndex = this.collectSingleSelectionGroupByLayerId();
          const activeLayers = Object.keys(adapter.store.getState().mapLayers ?? {});
          for (const activeId of activeLayers) {
            if (activeId !== catalogLayerId && groupIndex.get(activeId) === singleSelectionGroupKey) {
              this.rememberSingleGroupInsertSlot(adapter, activeId, preferredGroupKey);
              this.removeFromLogicalOrder(activeId);
              this.logicalLayerRole.delete(activeId);
              this.dynamicLayerRequests.delete(activeId);
              adapter.removeLogicalLayer(activeId);
            }
          }
        }

        const legendRole = this.resolveCatalogLegendRole(catalogLayerId, layerInformation.layer, singleSelectionGroupKey ?? undefined);
        const singleGroupOptions = this.resolveSingleGroupInsertionOptions(catalogLayerId, options, preferredGroupKey);
        const layerInsertOptions = this.computeInsertOptionsForLayer(legendRole, singleGroupOptions);
        const layerInformationWithLegendRole: LayerInformation = {
          ...layerInformation,
          layer: {
            ...layerInformation.layer,
            metadata: {
              ...(this.getLayerMetadata(layerInformation.layer) ?? {}),
              legendRole,
              ...(singleSelectionGroupKey ? { singleSelectionGroupKey } : {}),
            },
          },
        };

        const success = await this.addLogicalLayerInternal(adapter, layerInformationWithLegendRole, layerInsertOptions);
        if (success) {
          const groupKey = this.getSingleSelectionGroupKeyForLayer(catalogLayerId, preferredGroupKey);
          if (groupKey) {
            this.singleGroupInsertSlotByGroup.delete(groupKey);
          }
          return true;
        }
      }

      const fallbackLayerId = this.getConfiguredFallbackLayerId(baseLayerInformation.layer);
      if (!fallbackLayerId) {
        return false;
      }

      return this.addRequestedLayer(adapter, { layerId: fallbackLayerId }, options, visitedLayerIds, preferredGroupKey);
    }

    // If the request looks like a catalog reference (has layerId/ref/catalogLayerId) but
    // was not resolved above, stop here — don't fall through to addInlineLayerWithTracking
    // with an incomplete spec (e.g. {layerId:'foo'} has no type/source and crashes MapLibre).
    const hasCatalogRef = typeof layerRequest.layerId === 'string'
      || typeof layerRequest.catalogLayerId === 'string'
      || typeof layerRequest.ref === 'string';
    if (hasCatalogRef) return false;

    if (this.isStyleRequest(layerRequest)) {
      const styleLayerInformation = await this.getLayerInformationFromStyleRequest(layerRequest);
      if (!styleLayerInformation || this.hasUnsupportedStyleComponents(styleLayerInformation)) {
        return false;
      }
      return this.addLogicalLayerInternal(adapter, styleLayerInformation, options);
    }

    const {
      beforeLayerId: _beforeLayerId,
      afterLayerId: _afterLayerId,
      fallbackLayer: _fallbackLayer,
      fallbackLayerId: _fallbackLayerId,
      fallbackRef: _fallbackRef,
      fallback: _fallback,
      ...nativeLayer
    } = layerRequest;
    return this.addInlineLayerWithTracking(adapter, nativeLayer, options);
  }

  private async getLayerInformationFromStyleRequest(layerRequest: LayerRequest): Promise<LayerInformation | null> {
    const inlineStyle = this.toRecord(layerRequest.style);
    const styleUrl = this.resolveStyleUrlFromRequest(layerRequest);
    if (!inlineStyle && !styleUrl) {
      return null;
    }

    const metadata = this.toRecord(layerRequest.metadata) ?? {};
    const styleRequestId = typeof layerRequest.id === 'string' && layerRequest.id.length > 0
      ? layerRequest.id
      : `runtime-style-${++this.runtimeStyleLayerCounter}`;

    if (inlineStyle) {
      return this.buildExpandedStyleLayer(
        {
          id: styleRequestId,
          type: 'style',
          metadata: {
            ...metadata,
            ...(styleUrl ? { styleUrl } : {}),
          },
        },
        inlineStyle,
        styleUrl,
      );
    }

    return this.expandStyleBackedLayer({
      id: styleRequestId,
      type: 'style',
      url: styleUrl ?? undefined, // what expandStyleBackedLayer reads
      metadata: {
        ...metadata,
        styleUrl: styleUrl ?? undefined,
      },
    } as AnyLayerConfig);
  }

  private toRecord(value: unknown): Record<string, unknown> | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private getLayerMetadata(layer: { metadata?: Record<string, unknown> } | null | undefined): Record<string, unknown> | null {
    return this.toRecord(layer?.metadata);
  }

  private isStyleBackedLayer(layer: AnyLayerConfig): boolean {
    if (layer.type !== 'style') return false;
    const composite = layer as CompositeStyleLayerConfig;
    return typeof composite.url === 'string' && composite.url.length > 0;
  }

  private getConfiguredFallbackLayerId(layer: AnyLayerConfig): string | null {
    if (typeof layer.fallbackLayerId === 'string' && layer.fallbackLayerId.length > 0) {
      return layer.fallbackLayerId;
    }

    const metadata = this.getLayerMetadata(layer);
    const fallbackLayerId = metadata?.fallbackLayerId;
    return typeof fallbackLayerId === 'string' && fallbackLayerId.length > 0 ? fallbackLayerId : null;
  }

  // Which sources and layer types an engine can draw is the adapter's to say:
  // this element only asks. An engine named here would have to be edited for
  // every new engine, and would be wrong for an engine added by a plugin.
  private isSourceSupportedByActiveEngine(source: SourceConfig): boolean {
    const sourceType = typeof source?.type === 'string' ? source.type : null;
    if (!sourceType) return false;
    return this.adapterInstance?.canDrawSource(source as { type: string; url?: unknown; tiles?: unknown; crs?: unknown }) ?? false;
  }

  private hasUnsupportedStyleComponents(layerInformation: LayerInformation): boolean {
    const layer = layerInformation.layer;
    if (layer.type === 'allmaps') {
      return !(this.adapterInstance?.canDrawLayerType('allmaps') ?? false);
    }
    if (layer.type === 'style') {
      const composite = layer as CompositeStyleLayerConfig;
      const localSources = composite.sources ?? {};
      // The sources themselves, not just their types: whether an engine can
      // draw a source can depend on more than its type — Cesium draws a vector
      // source with a z/x/y template, not one given as TileJSON — and a bare
      // type left it nothing to judge by, so it refused every one.
      const sources: SourceConfig[] = [];
      for (const rawSrc of Object.values(localSources)) {
        if (typeof rawSrc === 'object' && rawSrc !== null && typeof (rawSrc as Record<string, unknown>).type === 'string') {
          sources.push(rawSrc as SourceConfig);
        }
      }
      // Also check catalog sources referenced by sub-layers
      const subLayers = (composite as any).layers ?? [];
      for (const sub of subLayers) {
        const srcId = typeof sub?.source === 'string' ? sub.source : null;
        if (!srcId || srcId in localSources) continue;
        const catalogSrc = this.layerDataConfig?.sources?.find((s) => s.id === srcId);
        if (catalogSrc && typeof (catalogSrc as any).type === 'string') sources.push(catalogSrc);
      }
      if (sources.length === 0) return false;
      return sources.some((source) => !this.isSourceSupportedByActiveEngine(source));
    }
    // StandardLayerConfig
    const sourceId = (layer as any).source;
    if (!sourceId) return false;
    const source = this.layerDataConfig?.sources?.find((s) => s.id === sourceId) ?? null;
    if (!source) return false;
    return !this.isSourceSupportedByActiveEngine(source);
  }

  /**
   * Whether this engine can draw a layer that carries its own definition.
   *
   * A layer offered by a GetCapabilities node or an EduGIS layer document is
   * never in the configuration: it arrives with its sources inline and is added
   * straight through `webmapx-add-layer`, bypassing the catalog entirely. Asking
   * `isCatalogLayerSupported` about it therefore asked the wrong question and
   * got the wrong answer — not found, so "unsupported for current engine",
   * which the tree then rendered as a disabled row. On nl.json that was 528
   * layers, none of which the engine had any trouble with.
   *
   * A spec that declares no sources at all is admitted: there is nothing to
   * judge, and refusing on no evidence is how this went wrong in the first
   * place.
   */
  public isLayerSpecSupported(spec: Record<string, unknown> | null | undefined): boolean {
    const sources = spec?.sources && typeof spec.sources === 'object'
      ? Object.values(spec.sources as Record<string, unknown>)
      : [];
    const declared = sources.filter((source): source is SourceConfig =>
      !!source && typeof source === 'object' && typeof (source as { type?: unknown }).type === 'string');
    if (declared.length === 0) {
      // A whole Portolan collection: its sources are known only after reading it, its protocol now.
      const styleUrl = spec?.styleUrl;
      return typeof styleUrl !== 'string' || !portolanTarget(styleUrl)
        || this.isSourceSupportedByActiveEngine({ id: styleUrl, type: 'vector', url: styleUrl } as SourceConfig);
    }
    return declared.every((source) => this.isSourceSupportedByActiveEngine(source));
  }

  public async isCatalogLayerSupported(layerId: string): Promise<boolean> {
    const layerInformation = this.getConfiguredLayerInformation(layerId);
    if (!layerInformation) {
      return false;
    }

    const supportedEngines = layerInformation.layer.metadata?.supportedEngines;
    if (supportedEngines) {
      return supportedEngines.includes(this.activeAdapterName as any);
    }

    if (!this.isStyleBackedLayer(layerInformation.layer)) {
      return !this.hasUnsupportedStyleComponents(layerInformation);
    }

    const expanded = await this.expandStyleBackedLayer(layerInformation.layer);
    if (!expanded) {
      return false;
    }

    return !this.hasUnsupportedStyleComponents(expanded);
  }

  private async addLogicalLayerInternal(
    adapter: IMap,
    layerInformation: LayerInformation,
    options?: LayerInsertOptions,
  ): Promise<boolean> {
    const enriched = inlineLayerSources(layerInformation.layer, this.layerDataConfig?.sources);
    let continuations: PagedSourceContinuation[] = [];
    if (enriched.sources && typeof enriched.sources === 'object') {
      // portolan:// first: a small collection resolves to a geoparquet:// GeoJSON
      // source, which the GeoJSON loader then reads.
      enriched.sources = { ...enriched.sources };
      await resolvePortolanSources(enriched.sources);
      continuations = await resolveGeoJSONSources(
        enriched.sources,
        timeOf(adapter.store.getState().mapTime),
        (url) => applyMapState(url, adapter.store.getState().lastClickedCoordinates),
      );
    }
    const layer = enriched;

    // Carry source-level bounds into layer.metadata.bounds so the layer overview's
    // "zoom to layer" button can use them — registerMapLayer only sees the layer
    // config, not the resolved catalog source.
    const layerMetadata = (layer.metadata && typeof layer.metadata === 'object') ? layer.metadata as Record<string, unknown> : undefined;
    if (!layerMetadata?.bounds && typeof (layer as any).source === 'string') {
      const sourceConfig = this.layerDataConfig?.sources?.find((s) => s.id === (layer as any).source) as { bounds?: [number, number, number, number] } | undefined;
      if (sourceConfig?.bounds) {
        layer.metadata = { ...(layerMetadata ?? {}), bounds: sourceConfig.bounds };
      }
    }
    layer.metadata = withPerViewExtent(layer.metadata, enriched.sources);

    let success: boolean;
    try {
      success = await adapter.addLayer(layer, options);
    } catch {
      return false;
    }
    if (success) {
      const metadata = (layer.metadata && typeof layer.metadata === 'object') ? layer.metadata as Record<string, unknown> : {};
      const role: LegendRole = metadata.legendRole === 'background' ? 'background' : 'overlay';
      this.logicalLayerRole.set(layer.id, role);
      this.insertIntoLogicalOrder(layer.id, options);
      const view = this.mapViewContext(adapter, typeof (layer as any).title === 'string' ? (layer as any).title : layer.id);
      for (const c of continuations) {
        c.run((data) => { const src = adapter.getSource(c.id); if (!src) return false; src.setData(data); return true; }, view);
      }
    }
    return success;
  }

  private async addInlineLayerWithTracking(adapter: IMap, nativeLayer: Record<string, unknown>, options?: LayerInsertOptions): Promise<boolean> {
    // Resolve any URL-backed geojson sources (incl. WFS paging/topojson) to
    // inline FeatureCollections before handing off to the adapter — mirrors
    // the catalog-layer path in addLogicalLayerInternal.
    let continuations: PagedSourceContinuation[] = [];
    if (nativeLayer.sources && typeof nativeLayer.sources === 'object') {
      nativeLayer.sources = { ...(nativeLayer.sources as Record<string, any>) };
      await resolvePortolanSources(nativeLayer.sources as Record<string, any>);
      continuations = await resolveGeoJSONSources(
        nativeLayer.sources as Record<string, any>,
        timeOf(adapter.store.getState().mapTime),
        (url) => applyMapState(url, adapter.store.getState().lastClickedCoordinates),
      );
    }
    nativeLayer.metadata = withPerViewExtent(nativeLayer.metadata, nativeLayer.sources as Record<string, any> | undefined);
    const metadata = (nativeLayer.metadata && typeof nativeLayer.metadata === 'object') ? nativeLayer.metadata as Record<string, unknown> : {};
    const role: LegendRole = metadata.legendRole === 'background' ? 'background' : 'overlay';
    const insertOptions = this.computeInsertOptionsForLayer(role, options);
    await adapter.addLayer(nativeLayer, insertOptions && Object.keys(insertOptions).length > 0 ? insertOptions : undefined);
    const layerId = typeof nativeLayer.id === 'string' ? nativeLayer.id : null;
    if (layerId) {
      this.logicalLayerRole.set(layerId, role);
      this.insertIntoLogicalOrder(layerId, insertOptions);
    }
    const view = this.mapViewContext(adapter, typeof nativeLayer.title === 'string' ? nativeLayer.title : (layerId ?? 'Layer'));
    for (const c of continuations) {
      c.run((data) => { const src = adapter.getSource(c.id); if (!src) return false; src.setData(data); return true; }, view);
    }
    return true;
  }

  /**
   * The map view for a source that loads what is in view (a WFS too large to
   * load whole). Until the map reports bounds of its own, the view is worked
   * out from its centre, zoom and size.
   */
  private mapViewContext(adapter: IMap, title: string): MapViewContext {
    return {
      currentBox: () => {
        const { center, zoom } = adapter.getViewportState();
        return viewBox(center, zoom, this.clientWidth || 1024, this.clientHeight || 768);
      },
      onViewEnd: (callback) => adapter.events.on('view-change-end', (e) =>
        callback([e.bounds.sw[0], e.bounds.sw[1], e.bounds.ne[0], e.bounds.ne[1]])),
      notify: (message) => { void showToast(`${title}: ${message}`, { variant: 'neutral' }); },
    };
  }

  private async applyInitialStateLayers(adapter: IMap, _layerData: LayerDataConfig): Promise<void> {
    // Before the layers, not with the rest of the permalink restore below: a
    // computed layer is generated for whatever moment the store holds when it
    // is added, so setting the clock afterwards would build every one of them
    // for now and then immediately rebuild it for the pinned moment.
    this.applyPermalinkTime(adapter);

    const activeLayerRefs = this.collectInitialActiveLayerRefs();
    const hiddenLayerRefs = this.collectInitialHiddenLayerRefs();
    for (const layerId of activeLayerRefs) {
      const success = await this.tryAddLayerRequest(adapter, { layerId });
      if (success && hiddenLayerRefs.has(layerId)) {
        adapter.setLayerVisibility(layerId, false);
      }
      if (!success) {
        this.dispatchEvent(new CustomEvent('webmapx-addlayer-failed', {
          detail: { layerId },
          bubbles: true,
          composed: true
        }));
      }
    }
    await this.restoreState();
    await this.applyPermalinkState(adapter);
    this.applyConfigTerrainState(adapter);
  }

  /**
   * Config-file terrain restore (state.terrainEnabled) — permalinks have their own terrain
   * flag (state.terrain) handled in applyPermalinkState, which takes precedence when present.
   * Both funnel into the same store dispatch that webmapx-3d-tool already reacts to by
   * calling adapter.setTerrainEnabled() against whichever hillshade layer is active.
   */
  private applyConfigTerrainState(adapter: IMap): void {
    if (getPermalinkStateForIndex(getMapDomIndex(this))) return;
    if (this.configInstance?.state?.terrainEnabled === true) {
      adapter.store.dispatch({ terrainEnabled: true }, 'UI');
    }
  }

  /**
   * Restores the map's clock from the permalink.
   *
   * `tm` absent means the map runs live, which is also the default — so there
   * is nothing to do for it, and a link shared today still says "now" when it
   * is opened next year. `tp` is only honoured alongside a pinned moment;
   * playing needs a moment to move, and the time tool is what actually runs the
   * loop, so a map configured without one restores the moment and stands still.
   */
  private applyPermalinkTime(adapter: IMap): void {
    const state = getPermalinkStateForIndex(getMapDomIndex(this));
    if (typeof state?.tm !== 'number' || !Number.isFinite(state.tm)) return;

    adapter.store.dispatch({ mapTime: { mode: 'pinned', at: state.tm * 1000 } }, 'INIT');
    if (typeof state.tp === 'number' && state.tp > 0) {
      adapter.store.dispatch({ mapTimePlay: state.tp * 1000 }, 'INIT');
    }
  }

  private async applyPermalinkState(adapter: IMap): Promise<void> {
    const state = getPermalinkStateForIndex(getMapDomIndex(this));
    if (!state) return;

    // Viewport is already applied at map init time in app.js; only layer state needs restoring here.
    // adapter.setLayerVisibility / setLayerOpacity mirror visible/transparency into
    // store.mapLayers themselves — no separate dispatch needed here.
    if (state.h && state.h.length > 0) {
      const mapLayers = adapter.store.getState().mapLayers ?? {};
      for (const layerId of state.h) {
        if (!mapLayers[layerId]) continue;
        adapter.setLayerVisibility(layerId, false);
      }
    }

    if (state.t) {
      const current = adapter.store.getState().mapLayers ?? {};
      for (const [layerId, transparency] of Object.entries(state.t)) {
        if (!current[layerId]) continue;
        adapter.setLayerOpacity(layerId, (100 - transparency) / 100);
      }
    }

    if (state.terrain) {
      adapter.store.dispatch({ terrainEnabled: true }, 'UI');
    }

    // Layers a tool owns are not in `l`; each tool rebuilds its own from this,
    // taking its entry when it attaches (`WebmapxBaseTool.applyToolState`).
    if (state.x && typeof state.x === 'object') {
      adapter.store.dispatch({ toolRestore: state.x }, 'INIT');
    }

    // Notify user about layers from the permalink that could not be loaded.
    // Exclude the auto-managed terrain hillshade layer — the 3D tool re-adds it
    // asynchronously when state.terrain is true, so it won't be in loadedLayers yet.
    const loadedLayers = adapter.store.getState().mapLayers ?? {};
    const missingLayers = state.l.filter(id =>
      !loadedLayers[id] && !(state.terrain && id === 'webmapx-terrain-hillshade')
    );
    if (missingLayers.length > 0) {
      void this.showPermalinkMissingLayersToast(missingLayers);
    }
  }

  private showPermalinkMissingLayersToast(missingLayers: string[]): void {
    const count = missingLayers.length;
    void showToast(
      `<strong>${count} layer${count > 1 ? 's' : ''} from the permalink could not be restored</strong><br>
      Layers may have been imported from files (not stored in permalink) or the map config may have changed:<br>
      <em>${missingLayers.join(', ')}</em>`,
      { variant: 'warning', duration: 16000 },
    );
  }

  private toLayerInformation(value: unknown): LayerInformation | null {
    const record = this.toRecord(value);
    const layerRecord = this.toRecord(record?.layer);
    if (!layerRecord) return null;

    const layerId = typeof layerRecord.id === 'string' ? layerRecord.id : null;
    const layerType = typeof layerRecord.type === 'string' ? layerRecord.type : null;
    if (!layerId || !layerType) return null;

    return { layer: layerRecord as unknown as AnyLayerConfig };
  }

  private isSubLayerSpec(value: unknown): value is SubLayerSpec {
    const record = this.toRecord(value);
    return !!record && typeof record.type === 'string';
  }

  private isSourceConfig(value: unknown): value is SourceConfig {
    const record = this.toRecord(value);
    return !!record && typeof record.id === 'string' && typeof record.type === 'string';
  }
}

if (!customElements.get('webmapx-map')) {
  customElements.define('webmapx-map', WebmapxMapElement);
}
