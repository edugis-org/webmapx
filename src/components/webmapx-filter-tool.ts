/**
 * Filter tool: shows only the features of a layer whose attributes meet the
 * viewer's conditions.
 *
 * A filter is a filter: what does not pass is not there, for any tool, for as
 * long as the filter is on. So by default the result is a *new* layer holding
 * only what passes, styled like the original, which is hidden. "Filter this
 * layer itself" filters the layer in place instead:
 *
 * - a GeoJSON layer has its data cut down (`setSourceData`), so edit, buffer
 *   and analysis — which read the source, not the drawing — see only what
 *   passes. A source another layer draws from too is split off first. The
 *   full data is kept here for Clear.
 * - a tiled layer has no data of its own to cut; it is drawn through the
 *   filter (`setSubLayers`), and every tool reads a tiled layer from what is
 *   drawn. A filter the layer already had keeps working underneath.
 *
 * The filter belongs to the layer, not to the panel: closing the tool leaves
 * it on. A permalink carries it as this tool's state; an engine switch replays
 * a new layer by itself and the in-place filters are put back.
 */
import { html, css, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { accentControlStyles } from './internal/accent-control-styles';
import { announce } from './internal/announce';
import { controlSurfaceStyles } from './internal/control-surface-styles';
import { formLabelStyles } from './internal/form-label-styles';
import { WebmapxModalTool } from './webmapx-modal-tool';
import type { IMap, LayerInsertOptions } from '../map/IMapInterfaces';
import type { IMapState } from '../store/IMapState';
import { attributeChoiceLabel, attributeTranslations } from '../utils/attribute-translations';
import { sampleLayerFeatures } from '../utils/layer-features';
import {
    OPERATOR_LABELS, carriesFilter, describeFilter, fieldsOf, filterCollection, filterExpression, isComplete,
    layerSourceRefs, needsValue, operatorsFor, readAppliedFilter, replaceFilter, sourceSharedWith,
    type AppliedFilter, type FilterCondition, type FilterField, type FilterOperator, type LayerFilter, type LayerSourceRef,
} from '../utils/layer-filter';

import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/checkbox/checkbox.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/select/select.js';
import '@shoelace-style/shoelace/dist/components/option/option.js';
import '@shoelace-style/shoelace/dist/components/radio-group/radio-group.js';
import '@shoelace-style/shoelace/dist/components/radio-button/radio-button.js';

const VECTOR_LAYER_TYPES = new Set([
    'fill', 'line', 'circle', 'symbol', 'geojson', 'vector', 'label', 'fill-extrusion', 'style',
]);

interface LayerOption {
    id: string;
    label: string;
}

function emptyCondition(): FilterCondition {
    return { field: '', kind: 'string', operator: '==', value: '' };
}

@customElement('webmapx-filter-tool')
export class WebmapxFilterTool extends WebmapxModalTool {
    readonly toolId = 'filter';

    protected get permalinkKey(): string {
        return 'filter';
    }

    @state() private layerId = '';
    @state() private sourceLayer = '';
    @state() private match: 'all' | 'any' = 'all';
    @state() private conditions: FilterCondition[] = [emptyCondition()];
    @state() private fields: FilterField[] = [];
    @state() private reading = false;
    @state() private busy = false;
    @state() private error: string | null = null;
    @state() private result = '';
    /** Filter this layer itself rather than adding a new one. */
    @state() private inPlace = false;
    /** The filters that are on: an in-place one by its layer, a new layer by its own id. */
    @state() private filters: ReadonlyMap<string, AppliedFilter> = new Map();

    /** Filters to put on once their layer is there: from a link, or from before an engine switch. */
    private pending = new Map<string, AppliedFilter>();
    /** The full data of each GeoJSON source a filter cut down, by layer and engine source id. */
    private originals = new Map<string, Map<string, GeoJSON.FeatureCollection>>();
    /** How many features were written to each of those sources, to see a layer come back whole. */
    private counts = new Map<string, Map<string, number>>();
    private lastAdapter: IMap | null = null;
    @state() private mapLayers: IMapState['mapLayers'] = {};
    private catalog: Record<string, unknown> = {};
    /** The features the fields were read from, and whether that is all of them. */
    private sample: { features: GeoJSON.Feature[]; complete: boolean } = { features: [], complete: false };
    private readToken = 0;
    private wasBusy = false;
    private work: Promise<unknown> = Promise.resolve();

    static styles = [accentControlStyles, formLabelStyles, controlSurfaceStyles, css`
        :host { display: block; }
        :host(:not([active])) .tool-content { display: none; }
        .tool-content {
            padding: var(--webmapx-tool-padding, var(--sl-spacing-medium));
            display: flex;
            flex-direction: column;
            gap: var(--webmapx-space-md, 0.75rem);
            font-size: var(--sl-font-size-small);
        }
        fieldset {
            margin: 0;
            min-width: 0;
            padding: 0.5rem;
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-md, 6px);
            display: flex;
            flex-direction: column;
            gap: 0.4rem;
        }
        legend { padding: 0 0.25rem; color: var(--color-text-secondary, #5a6773); }
        .value { display: block; }
        .value input {
            box-sizing: border-box;
            width: 100%;
            min-height: 30px;
            padding: 0 0.6rem;
            font: inherit;
            color: inherit;
            background: var(--sl-input-background-color, transparent);
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-sm, 4px);
        }
        .value input:focus-visible {
            outline: 2px solid var(--webmapx-focus-color, var(--color-primary, #1b6ec2));
            outline-offset: 1px;
        }
        .actions { display: flex; gap: 0.5rem; }
        .actions .main-action { flex: 1; }
        .note, .result { color: var(--color-text-secondary, #5a6773); }
        .error { color: var(--color-danger, #b3261e); }
    `];

    protected onMapAttached(adapter: IMap): void {
        super.onMapAttached(adapter);
        // Another engine builds its layers from the config again: unfiltered,
        // and with all the data they were configured with. A new layer this
        // tool made is replayed by the map itself, since it was added through
        // addLayerRequest, so only the in-place filters have to be put back.
        if (this.lastAdapter && this.lastAdapter !== adapter) {
            const kept = new Map<string, AppliedFilter>();
            for (const [id, applied] of this.filters) {
                if (applied.mode === 'layer') kept.set(id, applied);
                else this.pending.set(id, applied);
            }
            this.filters = kept;
            this.originals.clear();
            this.counts.clear();
        }
        this.lastAdapter = adapter;
    }

    protected onActivate(): void {
        if (!this.layerId) this.selectLayer(this.defaultLayerId());
        else void this.readFields();
    }

    protected onStateChanged(next: IMapState): void {
        super.onStateChanged(next);
        this.catalog = next.attributeMetadata ?? {};
        const busy = next.mapBusy === true;
        const settled = this.wasBusy && !busy;
        this.wasBusy = busy;
        if (next.mapLayers !== this.mapLayers) {
            this.mapLayers = next.mapLayers ?? {};
            if (!this.busy) {
                this.dropLost();
                this.applyPending();
                if (this.layerId && !(this.layerId in this.mapLayers)) this.selectLayer('');
            }
        }
        // The tiles of the current view arrived: there may be attributes now.
        if (settled && this.active && this.layerId && this.fields.length === 0) void this.readFields();
        if (this.active && !this.layerId && this.layers.length > 0 && !this.busy) this.selectLayer(this.defaultLayerId());
    }

    /**
     * Forgets an in-place filter whose layer came back without it: the layer
     * was removed and added again, and starts clean. A layer that is merely
     * away is kept — a rebuild by any other panel takes it off the map for a
     * moment — and so is a new layer the tool made, which is the filter.
     */
    private dropLost(): void {
        const lost = [...this.filters].filter(([id, applied]) => {
            if (!(id in this.mapLayers)) return false;
            if (applied.mode === 'render') {
                const subs = this.adapter?.getSubLayers(id);
                return !!subs && !carriesFilter(subs, applied.filter);
            }
            return applied.mode === 'data' && !this.stillCut(id);
        }).map(([id]) => id);
        if (lost.length === 0) return;
        const kept = new Map(this.filters);
        for (const id of lost) {
            kept.delete(id);
            this.originals.delete(id);
            this.counts.delete(id);
        }
        if (lost.includes(this.layerId)) this.conditions = [emptyCondition()];
        this.filters = kept;
        this.publish();
    }

    /** Whether a cut-down layer still holds what was written to it: added again, it holds all its data. */
    private stillCut(layerId: string): boolean {
        for (const [engineId, count] of this.counts.get(layerId) ?? []) {
            const data = this.adapter?.getSourceData(engineId);
            if (data && typeof data === 'object' && data.features.length !== count) return false;
        }
        return true;
    }

    private applyPending(): void {
        for (const [id, applied] of [...this.pending]) {
            if (applied.mode === 'layer') {
                // Already there: the map replayed it, or the link restored it.
                if (id in this.mapLayers) {
                    this.pending.delete(id);
                    this.record(id, applied);
                    continue;
                }
                const from = applied.from!;
                if (!(from in this.mapLayers) || !this.adapter?.getSubLayers(from)) continue;
                this.pending.delete(id);
                void this.run(() => this.apply(from, applied.filter, 'layer', { id, keepOriginal: true }));
                continue;
            }
            if (!(id in this.mapLayers) || !this.adapter?.getSubLayers(id)) continue;
            this.pending.delete(id);
            void this.run(() => this.apply(id, applied.filter, applied.mode));
        }
    }

    protected applyToolState(saved: Record<string, unknown>): void {
        for (const [id, raw] of Object.entries(saved)) {
            const applied = readAppliedFilter(raw);
            if (applied) this.pending.set(id, applied);
        }
        this.applyPending();
    }

    private record(id: string, applied: AppliedFilter | null): void {
        const updated = new Map(this.filters);
        if (applied) updated.set(id, applied);
        else updated.delete(id);
        this.filters = updated;
        this.publish();
    }

    private publish(): void {
        const on = Object.fromEntries([...this.filters].filter(([id]) => id in this.mapLayers));
        this.publishToolState(Object.keys(on).length > 0 ? on : null);
    }

    /** The in-place filter on a layer, if any: what Clear takes off and the form starts from. */
    private inPlaceFilter(layerId: string): AppliedFilter | null {
        const applied = this.filters.get(layerId);
        return applied && applied.mode !== 'layer' ? applied : null;
    }

    /**
     * The layers that can be filtered, topmost first. Asked each time: a layer
     * is in the store a moment before the adapter can say how it is built.
     */
    private get layers(): LayerOption[] {
        return Object.entries(this.mapLayers)
            .filter(([id, meta]) => (!meta.layerType || VECTOR_LAYER_TYPES.has(meta.layerType))
                && this.adapter?.canRebuildLayer(id) === true)
            .map(([id, meta]) => ({ id, label: meta.label ?? id }))
            .reverse();
    }

    /** The topmost visible layer: the one the viewer is looking at. */
    private defaultLayerId(): string {
        const layers = this.layers;
        return (layers.find((layer) => this.mapLayers[layer.id]?.visible !== false) ?? layers[0])?.id ?? '';
    }

    private sourceLayersOf(layerId: string): string[] {
        const names = (this.adapter?.getSubLayers(layerId) ?? []).map((sub) => sub['source-layer']);
        return [...new Set(names.filter((name): name is string => typeof name === 'string' && name !== ''))];
    }

    private selectLayer(layerId: string): void {
        const on = this.inPlaceFilter(layerId)?.filter;
        this.layerId = layerId;
        this.sourceLayer = on?.sourceLayer ?? this.sourceLayersOf(layerId)[0] ?? '';
        this.match = on?.match ?? 'all';
        this.conditions = on ? on.conditions.map((c) => ({ ...c })) : [emptyCondition()];
        this.error = null;
        this.result = '';
        this.fields = [];
        if (layerId && this.active) void this.readFields();
    }

    private async readFields(): Promise<void> {
        const token = ++this.readToken;
        const layerId = this.layerId;
        if (!this.adapter || !layerId) return;
        this.reading = true;
        // The form appears first; a large layer takes a moment to walk.
        await this.updateComplete;
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
        const sample = await sampleLayerFeatures(this.adapter, layerId, {
            sourceId: this.mapLayers[layerId]?.sourceId,
            sourceLayer: this.sourceLayer || undefined,
        });
        if (token !== this.readToken) return;
        this.reading = false;
        const read = fieldsOf(sample.features ?? []);
        this.sample = { features: sample.features ?? [], complete: sample.complete };
        // Tiles that are drawn through the filter may have fewer values, or
        // nothing at all: what was read before still describes the layer.
        if (read.length > 0 && !(this.filters.has(layerId) && this.fields.length > 0 && !sample.complete)) this.fields = read;
    }

    /** One change at a time: each reads the layer as the previous one left it. */
    private run<T>(task: () => Promise<T>): Promise<T | false> {
        const run = this.work.then(async () => {
            this.busy = true;
            try {
                return await task();
            } finally {
                this.busy = false;
            }
        });
        this.work = run.catch((error) => { console.warn('[webmapx-filter-tool] filter failed', error); });
        return run.catch(() => false as const);
    }

    /** The layer's GeoJSON sources. A tiled layer has none: its data is only ever what is drawn. */
    private geojsonRefs(layerId: string): LayerSourceRef[] {
        return layerSourceRefs(layerId, this.mapLayers[layerId])
            .filter((ref) => this.adapter?.getSourceConfig(ref.engineId)?.type === 'geojson');
    }

    /**
     * All of a GeoJSON source's features. A source added from a url may answer
     * with the url, and then the layer is asked, which reads the whole source
     * too — but only when the layer draws from that one source alone.
     */
    private async fullData(layerId: string, engineId: string, sourceCount: number): Promise<GeoJSON.FeatureCollection | null> {
        const data = this.adapter?.getSourceData(engineId);
        if (data && typeof data === 'object' && Array.isArray(data.features)) return data;
        if (sourceCount !== 1 || !this.adapter) return null;
        const read = await this.adapter.queryLayerFeatures(layerId).catch(() => null);
        return read && Array.isArray(read.features) ? read : null;
    }

    /**
     * Replaces a layer's sublayers and gives it back the visibility and
     * transparency it had: a rebuild adds the layer as its config has it.
     */
    private async rebuild(layerId: string, sublayers: Array<Record<string, unknown>>): Promise<boolean> {
        const adapter = this.adapter;
        if (!adapter) return false;
        const { visible, transparency } = this.mapLayers[layerId] ?? {};
        if (!(await adapter.setSubLayers(layerId, sublayers))) return false;
        const now = adapter.store.getState().mapLayers?.[layerId];
        if (visible === false && now?.visible !== false) adapter.setLayerVisibility(layerId, false);
        if (typeof transparency === 'number' && (now?.transparency ?? 0) !== transparency) {
            adapter.setLayerOpacity(layerId, (100 - transparency) / 100);
        }
        return true;
    }

    /**
     * Puts `filter` on `layerId` in the way `mode` says, and records it. For
     * `layer`, the record is filed under the new layer; `id` asks for a given
     * id (a link restoring it), and `keepOriginal` leaves the original as the
     * link has it rather than hiding it.
     */
    private async apply(
        layerId: string, filter: LayerFilter, mode: AppliedFilter['mode'],
        options: { id?: string; keepOriginal?: boolean } = {},
    ): Promise<{ id: string; kept: number | null; total: number | null } | false> {
        if (mode === 'layer') {
            const made = await this.makeLayer(layerId, filter, options.id);
            if (!made) return false;
            if (!options.keepOriginal) this.adapter?.setLayerVisibility(layerId, false);
            this.record(made.id, { filter, mode, from: layerId });
            return made;
        }
        if (mode === 'data') {
            const cut = await this.cutData(layerId, filter);
            if (!cut) return false;
            this.record(layerId, { filter, mode });
            return { id: layerId, ...cut };
        }
        const subs = this.adapter?.getSubLayers(layerId);
        if (!subs || !(await this.rebuild(layerId, replaceFilter(subs, this.inPlaceFilter(layerId)?.filter ?? null, filter)))) return false;
        this.record(layerId, { filter, mode });
        return { id: layerId, kept: null, total: null };
    }

    /**
     * A new layer holding only what passes. A GeoJSON source is copied with
     * just those features, so every tool that reads the new layer — edit,
     * buffer, analysis — reads them alone; a tiled source has no data to copy
     * and is drawn through the filter instead, which the map's own feature
     * queries honour. The style, sublayer filters included, is the original's.
     */
    private async makeLayer(layerId: string, filter: LayerFilter, requestedId?: string): Promise<{ id: string; kept: number | null; total: number | null } | false> {
        const adapter = this.adapter;
        const host = this.mapHost as unknown as {
            addLayerRequest?: (config: Record<string, unknown>, fallback?: unknown, options?: LayerInsertOptions) => Promise<boolean>;
        } | null;
        const subs = adapter?.getSubLayers(layerId);
        const entry = this.mapLayers[layerId];
        if (!adapter || !subs?.length || !host?.addLayerRequest) return false;

        const refs = layerSourceRefs(layerId, entry);
        const sources: Record<string, unknown> = {};
        const tiled = new Set<string>();
        let kept: number | null = null;
        let total: number | null = null;
        for (const ref of refs) {
            const { id: _id, ...config } = adapter.getSourceConfig(ref.engineId) ?? {};
            if (config.type === 'geojson') {
                const data = await this.fullData(layerId, ref.engineId, refs.length);
                if (!data) return false;
                const cut = filterCollection(data, filter);
                sources[ref.key] = { ...config, data: cut };
                kept = (kept ?? 0) + cut.features.length;
                total = (total ?? 0) + data.features.length;
            } else if (typeof config.type === 'string') {
                sources[ref.key] = config;
                tiled.add(ref.key);
            } else {
                return false;
            }
        }
        if (Object.keys(sources).length === 0) return false;

        const id = requestedId ?? this.freshId(layerId);
        const throughFilter = replaceFilter(subs, null, filter);
        const layers = subs.map((sub, i) => ({
            ...(tiled.has(sub.source as string) ? throughFilter[i] : sub),
            id: `${id}-${i}`,
        }));
        const label = `${entry?.label ?? layerId}: ${describeFilter(filter)}`;
        const config: Record<string, unknown> = {
            id,
            type: 'style',
            version: 8,
            sources,
            layers,
            metadata: {
                label,
                title: label,
                ownerTool: this.permalinkKey,
                ...(entry?.attributes ? { attributes: entry.attributes } : {}),
            },
        };
        // Just above the original, where the viewer was looking.
        const order = Object.keys(this.mapLayers);
        const above = order[order.indexOf(layerId) + 1];
        if (!(await host.addLayerRequest(config, undefined, above ? { beforeLayerId: above } : undefined))) return false;
        return { id, kept, total };
    }

    private freshId(layerId: string): string {
        const taken = (id: string) => id in this.mapLayers || this.filters.has(id) || this.pending.has(id);
        let id = `${layerId}-filtered`;
        for (let n = 2; taken(id); n += 1) id = `${layerId}-filtered-${n}`;
        return id;
    }

    /**
     * Cuts a GeoJSON layer's data down to what passes (`null` puts it all
     * back). What does not pass is then gone for every tool, not merely
     * undrawn. The full data is kept here so a new filter starts from all of
     * it and Clear can give it back.
     *
     * A source another layer draws from too is split off first: the filter is
     * on this layer, and sharing a source is the implementation's business.
     */
    private async cutData(layerId: string, filter: LayerFilter | null): Promise<{ kept: number; total: number } | false> {
        const adapter = this.adapter;
        if (!adapter) return false;
        let originals = this.originals.get(layerId);
        if (!originals) {
            if (!filter) return { kept: 0, total: 0 };
            const refs = this.geojsonRefs(layerId);
            if (refs.length === 0) return false;
            originals = new Map();
            for (const ref of refs) {
                const data = await this.fullData(layerId, ref.engineId, refs.length);
                if (!data) return false;
                originals.set(ref.engineId, data);
            }
            this.originals.set(layerId, originals);
        }

        const shared = [...originals.keys()].filter((engineId) =>
            sourceSharedWith(engineId, layerId, this.mapLayers as Record<string, Record<string, unknown>>));
        if (filter && shared.length > 0) {
            const keyOf = new Map(layerSourceRefs(layerId, this.mapLayers[layerId]).map((ref) => [ref.key, ref.engineId]));
            // One object per source, so sublayers that shared it share the copy.
            const copies = new Map(shared.map((engineId) => {
                const { id: _id, ...config } = adapter.getSourceConfig(engineId) ?? { type: 'geojson' };
                return [engineId, { ...config, data: filterCollection(originals!.get(engineId)!, filter) }];
            }));
            const before = adapter.getSubLayers(layerId) ?? [];
            const split = before.map((sub) => {
                const engineId = typeof sub.source === 'string' ? keyOf.get(sub.source) : undefined;
                return engineId && copies.has(engineId) ? { ...sub, source: copies.get(engineId) } : sub;
            });
            if (!(await this.rebuild(layerId, split))) return false;
            // The copy is the layer's own now, under a key of its own.
            const after = adapter.getSubLayers(layerId) ?? [];
            for (const engineId of shared) {
                const sub = before.find((s) => typeof s.source === 'string' && keyOf.get(s.source) === engineId);
                const key = after.find((s) => s.id === sub?.id)?.source;
                if (typeof key !== 'string') return false;
                originals.set(`${layerId}:${key}`, originals.get(engineId)!);
                originals.delete(engineId);
            }
        }

        let kept = 0;
        let total = 0;
        const counts = new Map<string, number>();
        const writes: Array<[string, GeoJSON.FeatureCollection]> = [];
        for (const [engineId, data] of originals) {
            const next = filter ? filterCollection(data, filter) : data;
            counts.set(engineId, next.features.length);
            writes.push([engineId, next]);
            kept += next.features.length;
            total += data.features.length;
        }
        if (filter) this.counts.set(layerId, counts);
        else {
            this.counts.delete(layerId);
            this.originals.delete(layerId);
        }
        for (const [engineId, next] of writes) {
            if (!adapter.setSourceData(engineId, next)) return false;
        }
        return { kept, total };
    }

    private get draft(): LayerFilter {
        return {
            match: this.match,
            conditions: this.conditions.filter(isComplete).map((c) => ({ ...c })),
            ...(this.sourceLayer && this.sourceLayersOf(this.layerId).length > 1 ? { sourceLayer: this.sourceLayer } : {}),
        };
    }

    private async handleApply(): Promise<void> {
        const layerId = this.layerId;
        const filter = this.draft;
        if (!filterExpression(filter)) return;
        this.error = null;
        const mode: AppliedFilter['mode'] = !this.inPlace ? 'layer'
            : this.geojsonRefs(layerId).length > 0 ? 'data' : 'render';
        const done = await this.run(() => this.apply(layerId, filter, mode));
        if (!done) {
            this.error = mode === 'layer' ? 'No filtered layer could be made from this layer.' : 'This layer could not be filtered.';
            return;
        }
        const counted = done.kept !== null && done.total !== null ? `${done.kept} of ${done.total} features match.` : '';
        this.result = mode === 'layer'
            ? `Added the layer “${this.mapLayers[done.id]?.label ?? done.id}”. ${counted}`.trim()
            : counted || 'Filter applied.';
        announce(this, this.result);
        if (mode !== 'layer') void this.readFields();
    }

    private async handleClear(): Promise<void> {
        const layerId = this.layerId;
        const applied = this.inPlaceFilter(layerId);
        if (applied) {
            const cleared = await this.run(async () => {
                if (applied.mode === 'data') {
                    if (!(await this.cutData(layerId, null))) return false;
                } else {
                    const subs = this.adapter?.getSubLayers(layerId);
                    if (!subs || !(await this.rebuild(layerId, replaceFilter(subs, applied.filter, null)))) return false;
                }
                this.record(layerId, null);
                return true;
            });
            if (!cleared) {
                this.error = 'The filter could not be removed.';
                return;
            }
        }
        this.conditions = [emptyCondition()];
        this.match = 'all';
        this.error = null;
        this.result = 'Filter removed.';
        announce(this, this.result);
        void this.readFields();
    }

    /** Always from the current list: two edits can arrive within one render. */
    private edit(index: number, change: Partial<FilterCondition>): void {
        this.conditions = this.conditions.map((c, i) => (i === index ? { ...c, ...change } : c));
        this.result = '';
    }

    private chooseField(index: number, name: string): void {
        const field = this.fields.find((f) => f.name === name);
        if (!field) return;
        const operators = operatorsFor(field.kind);
        const { operator } = this.conditions[index];
        this.edit(index, {
            field: name,
            kind: field.kind,
            operator: operators.includes(operator) ? operator : operators[0],
            value: field.kind === 'boolean' ? 'true' : '',
        });
    }

    get toolTip(): string {
        if (!this.layerId || this.result) return '';
        if (!this.conditions.some(isComplete)) return 'Choose an attribute and a value to filter by.';
        return this.inPlace
            ? 'Press Filter to keep only the matching features in this layer.'
            : 'Press Filter to add a layer with only the matching features.';
    }

    /** An option list by position: Shoelace option values cannot hold spaces, names can. */
    private renderSelect(label: string, names: string[], labels: string[], selected: string, choose: (name: string) => void, disabled = false): TemplateResult {
        const index = names.indexOf(selected);
        return html`
            <sl-select size="small" hoist label=${label} placeholder="Choose…"
                .value=${index >= 0 ? String(index) : ''}
                ?disabled=${disabled || this.busy}
                @sl-change=${(e: Event) => {
                    const name = names[Number((e.target as HTMLSelectElement).value)];
                    if (name !== undefined && name !== selected) choose(name);
                }}>
                ${names.map((_, i) => html`<sl-option value=${String(i)}>${labels[i]}</sl-option>`)}
            </sl-select>`;
    }

    private renderCondition(condition: FilterCondition, index: number): TemplateResult {
        const translations = attributeTranslations(
            (this.mapLayers[this.layerId] as Record<string, unknown> | undefined)?.attributes, this.catalog);
        // A saved condition may name a field the current view has none of.
        const names = this.fields.map((f) => f.name);
        if (condition.field && !names.includes(condition.field)) names.unshift(condition.field);
        const operators = operatorsFor(condition.kind);
        const values = this.fields.find((f) => f.name === condition.field)?.values ?? [];
        return html`
            <fieldset>
                <legend>Condition ${index + 1}</legend>
                ${this.renderSelect('Attribute', names, names.map((n) => attributeChoiceLabel(n, translations)),
                    condition.field, (name) => this.chooseField(index, name), names.length === 0)}
                ${condition.field ? this.renderSelect('Test', operators, operators.map((o) => OPERATOR_LABELS[o]),
                    condition.operator, (o) => this.edit(index, { operator: o as FilterOperator })) : nothing}
                ${condition.field && needsValue(condition.operator) ? (condition.kind === 'boolean'
                    ? this.renderSelect('Value', ['true', 'false'], ['true', 'false'], condition.value, (value) => this.edit(index, { value }))
                    : html`
                    <label class="value">Value
                        <input type="text" list="values-${index}" autocomplete="off"
                            inputmode=${condition.kind === 'number' ? 'decimal' : 'text'}
                            .value=${condition.value}
                            @input=${(e: Event) => this.edit(index, { value: (e.target as HTMLInputElement).value })}
                            @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') void this.handleApply(); }}>
                        <datalist id="values-${index}">${values.map((v) => html`<option value=${v}></option>`)}</datalist>
                    </label>`) : nothing}
                ${this.conditions.length > 1 ? html`
                    <sl-button size="small" @click=${() => { this.conditions = this.conditions.filter((_, i) => i !== index); }}>
                        Remove condition ${index + 1}
                    </sl-button>` : nothing}
            </fieldset>`;
    }

    protected render(): TemplateResult {
        const layers = this.layers;
        if (layers.length === 0) {
            return html`<div class="tool-content">Add a layer with points, lines or areas to the map first.</div>`;
        }
        const sourceLayers = this.sourceLayersOf(this.layerId);
        const limited = this.fields.length > 0 && !this.sample.complete;
        return html`
            <div class="tool-content">
                ${this.renderSelect('Layer', layers.map((l) => l.id),
                    layers.map((l) => (this.inPlaceFilter(l.id) ? `${l.label} (filtered)` : l.label)),
                    this.layerId, (id) => this.selectLayer(id))}
                ${sourceLayers.length > 1 ? this.renderSelect('Sub-layer', sourceLayers, sourceLayers, this.sourceLayer, (name) => {
                    this.sourceLayer = name;
                    this.conditions = [emptyCondition()];
                    this.fields = [];
                    void this.readFields();
                }, this.inPlaceFilter(this.layerId)?.mode === 'render') : nothing}

                ${this.conditions.length > 1 ? html`
                    <sl-radio-group size="small" label="Show features that meet" .value=${this.match}
                        @sl-change=${(e: Event) => { this.match = (e.target as HTMLInputElement).value === 'any' ? 'any' : 'all'; this.result = ''; }}>
                        <sl-radio-button value="all">All conditions</sl-radio-button>
                        <sl-radio-button value="any">Any condition</sl-radio-button>
                    </sl-radio-group>` : nothing}

                ${this.conditions.map((condition, index) => this.renderCondition(condition, index))}

                ${this.reading ? html`<div class="note">Reading attributes…</div>` : nothing}
                ${!this.reading && this.fields.length === 0 ? html`
                    <div class="note">No features to read attributes from. Zoom or pan to where the layer is drawn.</div>` : nothing}
                ${limited ? html`<div class="note">Attributes and suggested values come from the current view only.</div>` : nothing}

                <sl-button size="small" ?disabled=${this.fields.length === 0 || this.busy}
                    @click=${() => { this.conditions = [...this.conditions, emptyCondition()]; }}>
                    <sl-icon slot="prefix" name="plus-lg"></sl-icon>Add condition
                </sl-button>
                <sl-checkbox size="small" .checked=${this.inPlace} ?disabled=${this.busy}
                    @sl-change=${(e: Event) => { this.inPlace = (e.target as HTMLInputElement).checked; this.result = ''; }}>
                    Filter this layer itself
                </sl-checkbox>
                ${this.inPlace ? html`
                    <div class="note">Features that do not match are gone from this layer, for every tool, until you press Clear.</div>` : nothing}
                <div class="actions">
                    <sl-button class="main-action" size="small" variant="primary"
                        ?disabled=${this.busy || !this.conditions.some(isComplete)}
                        @click=${() => void this.handleApply()}>
                        <sl-icon slot="prefix" name="funnel"></sl-icon>Filter
                    </sl-button>
                    ${this.inPlaceFilter(this.layerId) ? html`
                        <sl-button class="clear" size="small" ?disabled=${this.busy}
                            @click=${() => void this.handleClear()}>Clear</sl-button>` : nothing}
                </div>
                ${this.result ? html`<div class="result">${this.result}</div>` : nothing}
                ${this.error ? html`<div class="error" role="alert">${this.error}</div>` : nothing}
            </div>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'webmapx-filter-tool': WebmapxFilterTool;
    }
}
