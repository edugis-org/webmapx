/**
 * Filter tool: shows only the features of a layer whose attributes meet the
 * viewer's conditions.
 *
 * The layer itself is filtered, in place: no copy, and Clear gives it back as
 * it was. A filter the layer already had keeps working underneath (see
 * utils/layer-filter.ts). It goes through `setSubLayers`, so it works on every
 * engine and travels with the layer's definition.
 *
 * The filter belongs to the layer, not to the panel: closing the tool leaves
 * it on. A permalink and an engine switch carry it as this tool's state.
 */
import { html, css, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';

import { accentControlStyles } from './internal/accent-control-styles';
import { announce } from './internal/announce';
import { controlSurfaceStyles } from './internal/control-surface-styles';
import { formLabelStyles } from './internal/form-label-styles';
import { WebmapxModalTool } from './webmapx-modal-tool';
import type { IMap } from '../map/IMapInterfaces';
import type { IMapState } from '../store/IMapState';
import { attributeChoiceLabel, attributeTranslations } from '../utils/attribute-translations';
import { sampleLayerFeatures } from '../utils/layer-features';
import {
    OPERATOR_LABELS, carriesFilter, fieldsOf, filterExpression, isComplete, needsValue, operatorsFor, readFilter,
    replaceFilter, type FilterCondition, type FilterField, type FilterOperator, type LayerFilter,
} from '../utils/layer-filter';
import { matchesFilter } from '../utils/maplibre-expression-evaluator';

import '@shoelace-style/shoelace/dist/components/button/button.js';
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
    /** The filters that are on, by layer. */
    @state() private filters: ReadonlyMap<string, LayerFilter> = new Map();

    /** Filters to put on once their layer is there: from a link, or from before an engine switch. */
    private pending = new Map<string, LayerFilter>();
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
        // Another engine builds its layers from the config again, unfiltered.
        if (this.lastAdapter && this.lastAdapter !== adapter) {
            for (const [id, filter] of this.filters) this.pending.set(id, filter);
            this.filters = new Map();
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
     * Forgets a filter whose layer came back without it: the layer was removed
     * and added again, and starts clean. A layer that is merely away is kept —
     * a rebuild by any other panel takes it off the map for a moment.
     */
    private dropLost(): void {
        const kept = new Map([...this.filters].filter(([id, filter]) => {
            const subs = id in this.mapLayers ? this.adapter?.getSubLayers(id) : null;
            return !subs || carriesFilter(subs, filter);
        }));
        if (kept.size === this.filters.size) return;
        if (this.filters.has(this.layerId) && !kept.has(this.layerId)) this.conditions = [emptyCondition()];
        this.filters = kept;
        this.publish();
    }

    private applyPending(): void {
        for (const [id, filter] of [...this.pending]) {
            if (!(id in this.mapLayers) || !this.adapter?.getSubLayers(id)) continue;
            this.pending.delete(id);
            void this.setFilter(id, filter);
        }
    }

    protected applyToolState(saved: Record<string, unknown>): void {
        for (const [id, raw] of Object.entries(saved)) {
            const filter = readFilter(raw);
            if (filter) this.pending.set(id, filter);
        }
        this.applyPending();
    }

    private publish(): void {
        const on = Object.fromEntries([...this.filters].filter(([id]) => id in this.mapLayers));
        this.publishToolState(Object.keys(on).length > 0 ? on : null);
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
        const on = this.filters.get(layerId);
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

    private setFilter(layerId: string, next: LayerFilter | null): Promise<boolean> {
        const run = this.work.then(async () => {
            const adapter = this.adapter;
            const subs = adapter?.getSubLayers(layerId);
            if (!adapter || !subs) return false;
            const previous = this.filters.get(layerId) ?? null;
            const { visible, transparency } = this.mapLayers[layerId] ?? {};
            this.busy = true;
            try {
                if (!(await adapter.setSubLayers(layerId, replaceFilter(subs, previous, next)))) return false;
                // A rebuild adds the layer as its config has it.
                const now = adapter.store.getState().mapLayers?.[layerId];
                if (visible === false && now?.visible !== false) adapter.setLayerVisibility(layerId, false);
                if (typeof transparency === 'number' && (now?.transparency ?? 0) !== transparency) {
                    adapter.setLayerOpacity(layerId, (100 - transparency) / 100);
                }
                const updated = new Map(this.filters);
                if (next) updated.set(layerId, next);
                else updated.delete(layerId);
                this.filters = updated;
                this.publish();
                return true;
            } finally {
                this.busy = false;
            }
        });
        this.work = run.catch((error) => { console.warn('[webmapx-filter-tool] filter failed', error); });
        return run.catch(() => false);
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
        const expression = filterExpression(filter);
        if (!expression) return;
        this.error = null;
        if (!(await this.setFilter(layerId, filter))) {
            this.error = 'This layer could not be filtered.';
            return;
        }
        const { features, complete } = this.sample;
        this.result = complete && this.layerId === layerId
            ? `${features.filter((f) => matchesFilter(expression, f as never)).length} of ${features.length} features match.`
            : 'Filter applied.';
        announce(this, this.result);
    }

    private async handleClear(): Promise<void> {
        const layerId = this.layerId;
        if (this.filters.has(layerId) && !(await this.setFilter(layerId, null))) {
            this.error = 'The filter could not be removed.';
            return;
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
        if (!this.layerId || this.filters.has(this.layerId)) return '';
        return this.conditions.some(isComplete)
            ? 'Press Filter to show only the matching features.'
            : 'Choose an attribute and a value to filter by.';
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
                    layers.map((l) => (this.filters.has(l.id) ? `${l.label} (filtered)` : l.label)),
                    this.layerId, (id) => this.selectLayer(id))}
                ${sourceLayers.length > 1 ? this.renderSelect('Sub-layer', sourceLayers, sourceLayers, this.sourceLayer, (name) => {
                    this.sourceLayer = name;
                    this.conditions = [emptyCondition()];
                    this.fields = [];
                    void this.readFields();
                }, this.filters.has(this.layerId)) : nothing}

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
                <div class="actions">
                    <sl-button class="main-action" size="small" variant="primary"
                        ?disabled=${this.busy || !this.conditions.some(isComplete)}
                        @click=${() => void this.handleApply()}>
                        <sl-icon slot="prefix" name="funnel"></sl-icon>Filter
                    </sl-button>
                    <sl-button class="clear" size="small" ?disabled=${this.busy || !this.filters.has(this.layerId)}
                        @click=${() => void this.handleClear()}>Clear</sl-button>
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
