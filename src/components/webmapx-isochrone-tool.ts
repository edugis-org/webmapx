import { announce } from './internal/announce';
import { html, css, TemplateResult, nothing } from 'lit';
import '@shoelace-style/shoelace/dist/components/icon-button/icon-button.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import { accentControlStyles } from './internal/accent-control-styles';
import { formLabelStyles } from './internal/form-label-styles';
import { addToMapButton, addLayerToggleStyles } from './internal/add-layer-icon';
import { helpTextStyles } from './internal/help-text-styles';
import { TouchPointerController } from './internal/touch-pointer';
import '@shoelace-style/shoelace/dist/components/select/select.js';
import '@shoelace-style/shoelace/dist/components/option/option.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import { customElement, state } from 'lit/decorators.js';
import { WebmapxModalTool } from './webmapx-modal-tool';
import type { IMap } from '../map/IMapInterfaces';
import type { LngLat, ClickEvent } from '../store/map-events';
import type { IMapState } from '../store/IMapState';
import { substituteApiKeys } from '../config/apikeys';
import { DATA_ROUTE, DATA_TOOL_HALO } from '../theme/data-colors';

const ISO_SOURCE_ID = 'webmapx-isochrone-source';
const ISO_FILL_ID   = 'webmapx-isochrone-fill';
const ISO_LINE_ID   = 'webmapx-isochrone-line';

type RangeType = 'time' | 'distance';
type ModeCategory = 'car' | 'truck' | 'motorcycle' | 'bicycle' | 'foot' | 'bus' | 'wheelchair';

interface IsoMode {
    value: string;
    label: string;
    category: ModeCategory;
}

interface IsoServiceDef {
    id: string;
    label: string;
    modes: IsoMode[];
    /**
     * Who computed the isochrone, and on whose data.
     *
     * A result layer outlives the panel that made it — it is saved, exported and
     * shared — and by then nothing else on the map says where the shape came
     * from. Both services here require the credit as a condition of use, and
     * both route over OpenStreetMap, so the data behind them is credited too.
     * The `|` separates the two, and the second half is spelled *exactly* as a
     * basemap spells it — the attribution control de-duplicates its parts by
     * text, so `Data: &copy; …` would sit under an OSM basemap's own credit as
     * a second, near-identical line, while this merges into it. No prefix
     * naming the result either: the layer beside it is already called
     * Isochrones.
     */
    attribution: string;
    keyPlaceholder: string | null;
    keyAttr: string | null;
    calculate(center: LngLat, ranges: number[], rangeType: RangeType, mode: string, key: string | null): Promise<GeoJSON.FeatureCollection>;
}

// RGBA colors indexed by contour rank (0 = smallest/innermost range)
const CONTOUR_RGBA = [
    'rgba(26, 150, 65, 0.5)',
    'rgba(120, 198, 121, 0.45)',
    'rgba(255, 255, 191, 0.4)',
    'rgba(253, 174, 97, 0.4)',
    'rgba(215, 25, 28, 0.35)',
    'rgba(170, 170, 170, 0.3)',
];

function contourRgba(rankSmallestFirst: number): string {
    return CONTOUR_RGBA[Math.min(rankSmallestFirst, CONTOUR_RGBA.length - 1)];
}

/** Build a MapLibre match expression: ['match', ['get', 'contour'], v1, rgba1, …, fallback] */
function buildColorMatch(sortedRangesAsc: number[]): unknown[] {
    const expr: unknown[] = ['match', ['get', 'contour']];
    sortedRangesAsc.forEach((r, i) => {
        expr.push(r, contourRgba(i));
    });
    expr.push('rgba(0,0,0,0)'); // transparent fallback, empty label → legend skips row
    return expr;
}

// ─── Service definitions ──────────────────────────────────────────────────────

const VALHALLA_MODES: IsoMode[] = [
    { value: 'auto',       label: 'Car',        category: 'car' },
    { value: 'truck',      label: 'Truck',      category: 'truck' },
    { value: 'motorcycle', label: 'Motorcycle', category: 'motorcycle' },
    { value: 'bicycle',    label: 'Bicycle',    category: 'bicycle' },
    { value: 'pedestrian', label: 'Pedestrian', category: 'foot' },
    { value: 'bus',        label: 'Bus',        category: 'bus' },
];

const ORS_MODES: IsoMode[] = [
    { value: 'driving-car',     label: 'Car',        category: 'car' },
    { value: 'driving-hgv',     label: 'Truck',      category: 'truck' },
    { value: 'cycling-regular', label: 'Bicycle',    category: 'bicycle' },
    { value: 'foot-walking',    label: 'Foot',       category: 'foot' },
    { value: 'wheelchair',      label: 'Wheelchair', category: 'wheelchair' },
];


const ISO_SERVICES: IsoServiceDef[] = [
    {
        id: 'openrouteservice',
        label: 'OpenRouteService',
        modes: ORS_MODES,
        attribution: '<a href="https://openrouteservice.org/" target="_blank" rel="noopener">openrouteservice.org</a> by HeiGIT | &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
        keyPlaceholder: '{key-openrouteservice}',
        keyAttr: 'ors-api-key',
        async calculate(center, ranges, rangeType, mode, key) {
            if (!key) throw new Error('No OpenRouteService API key configured.');
            // ORS uses seconds for time, meters for distance
            const converted = ranges.map(r => rangeType === 'time' ? r * 60 : r * 1000);
            const resp = await fetch(`https://api.heigit.org/openrouteservice/v2/isochrones/${mode}`, {
                method: 'POST',
                headers: { 'Authorization': key, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    locations: [[center[0], center[1]]],
                    range: converted,
                    range_type: rangeType,
                }),
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({}));
                throw new Error((err as any)?.error?.message ?? `ORS ${resp.status}`);
            }
            const fc: GeoJSON.FeatureCollection = await resp.json();
            // ORS value is in seconds (time) or meters (distance) — normalize to user-friendly units
            const sorted = [...fc.features].sort((a, b) => {
                const av = (a.properties as any)?.value ?? 0;
                const bv = (b.properties as any)?.value ?? 0;
                return bv - av;
            });
            sorted.forEach(f => {
                const raw = (f.properties as any)?.value ?? 0;
                (f.properties as any).contour = rangeType === 'time' ? Math.round(raw / 60) : Math.round(raw / 100) / 10;
            });
            return { ...fc, features: sorted };
        },
    },
    {
        id: 'valhalla',
        label: 'Valhalla (free)',
        modes: VALHALLA_MODES,
        attribution: '<a href="https://valhalla.github.io/valhalla/" target="_blank" rel="noopener">Valhalla</a>, hosted by <a href="https://www.fossgis.de/" target="_blank" rel="noopener">FOSSGIS e.V.</a> | &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
        keyPlaceholder: null,
        keyAttr: null,
        async calculate(center, ranges, rangeType, mode) {
            const contours = ranges.map(r =>
                rangeType === 'time' ? { time: r } : { distance: r }
            );
            const resp = await fetch('https://valhalla1.openstreetmap.de/isochrone', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    locations: [{ lon: center[0], lat: center[1] }],
                    costing: mode,
                    contours,
                    polygons: true,
                }),
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({}));
                throw new Error((err as any)?.error ?? `Valhalla ${resp.status}`);
            }
            const fc: GeoJSON.FeatureCollection = await resp.json();
            // Sort outermost first (largest contour value) so inner polygons render on top
            const sorted = [...fc.features].sort((a, b) => {
                const av = (a.properties as any)?.contour ?? 0;
                const bv = (b.properties as any)?.contour ?? 0;
                return bv - av;
            });
            // contour property already set by Valhalla (minutes or km)
            return { ...fc, features: sorted };
        },
    },
];

/**
 * A detached copy of a GeoJSON collection.
 *
 * `structuredClone` where the browser has it, a JSON round trip otherwise —
 * GeoJSON is plain data, so the round trip loses nothing it carries.
 */
function deepCopy<T>(value: T): T {
    return typeof structuredClone === 'function'
        ? structuredClone(value)
        : JSON.parse(JSON.stringify(value)) as T;
}

const SERVICE_MAP = new Map(ISO_SERVICES.map(s => [s.id, s]));

// ─── Component ────────────────────────────────────────────────────────────────

@customElement('webmapx-isochrone-tool')
export class WebmapxIsochroneTool extends WebmapxModalTool {
    readonly toolId = 'isochrone';

    @state() private center: LngLat | null = null;
    /** Instructions say "Tap" on a touch screen and "Click" elsewhere. */
    private readonly touch = new TouchPointerController(this);

    /** The next step, shown on the map under the panel. */
    get toolTip(): string {
        return this.center
            ? `${this.touch.click} the map to move the centre, then press Calculate.`
            : `${this.touch.click} the map to set the centre point.`;
    }

    @state() private serviceId = 'valhalla';
    @state() private mode = 'auto';
    @state() private rangeType: RangeType = 'time';
    @state() private rangesInput = '5, 10, 15, 20';
    /** Colour ramp of the latest answer, so preview layers rebuilt for a new credit start in it. */
    private contourColors: unknown[] | null = null;
    @state() private loading = false;
    /** The legend layer "Add as map layer" made of the current result, so the same button can take it off again. */
    @state() private addedLayerId: string | null = null;
    /** The layer is added asynchronously: only once the store has listed it does its absence mean it was removed. */
    private addedLayerSeen = false;
    @state() private error: string | null = null;

    private currentFc: GeoJSON.FeatureCollection | null = null;
    /** Whose credit the preview layers currently carry, so it is rebuilt only when it changes. */
    private previewAttribution: string | null = null;
    private unsubClick: (() => void) | null = null;
    private layersCreated = false;

    static styles = [addLayerToggleStyles, accentControlStyles, formLabelStyles, helpTextStyles, css`
        :host { display: block; padding: var(--webmapx-tool-padding, 0); font-size: 0.875rem; }
        label { display: block; margin-bottom: 0.25rem; }
        .row { display: flex; gap: 0.5rem; align-items: center; margin-bottom: var(--webmapx-space-md, 0.75rem); }
        /* The panel's padding is the space under the last row; its own margin would add to it. */
        .row:last-child, .field:last-child { margin-bottom: 0; }
        sl-select, sl-input { flex: 1; min-width: 0; }
        /* A row whose fields carry their labels above: buttons line up with the field, not the label. */
        .row.fields { align-items: flex-end; }
        button { padding: 0.35rem 0.75rem; border: 1px solid var(--color-border, #d5dce3); border-radius: 4px; background: var(--color-background, #fff); cursor: pointer; font-size: 0.875rem; color: var(--color-text-primary, #16202a); }
        sl-button.calculate { flex: 1; }
        button:disabled { opacity: 0.5; cursor: default; }
        .field { margin-bottom: var(--webmapx-space-md, 0.75rem); }
        .error { color: var(--sl-color-danger-600, #c00); font-size: 0.8rem; margin-top: 0.25rem; }
        .center-row { display: flex; align-items: center; gap: 0.5rem; margin-bottom: var(--webmapx-space-md, 0.75rem); font-size: 0.8rem; color: var(--color-text-secondary, #5a6773); }
        .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--webmapx-data-route, #2563eb); display: inline-block; flex-shrink: 0; }
        .spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid var(--color-border, #d5dce3); border-top-color: var(--color-primary, #2b6c8f); border-radius: 50%; animation: spin 0.6s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
    `];

    // ─── Config helpers ───────────────────────────────────────────────────────

    private getToolAttr(name: string): string | undefined {
        const toolId = this.getAttribute('tool-id');
        const groups = this.toolsConfig ? Object.values(this.toolsConfig) : [];
        for (const group of groups) {
            const items = Array.isArray((group as any)?.items) ? (group as any).items : [];
            for (const item of items) {
                if (item?.id === toolId && typeof item[name] === 'string') return item[name] as string;
            }
        }
        return undefined;
    }

    private get configuredService(): string | null {
        const v = this.getToolAttr('routingService');
        if (!v || v === 'all') return null;
        return SERVICE_MAP.has(v) ? v : null;
    }

    private serviceHasKey(svc: IsoServiceDef): boolean {
        if (!svc.keyPlaceholder) return true;
        return this.getApiKey(svc) !== null;
    }

    private getApiKey(svc: IsoServiceDef): string | null {
        if (!svc.keyPlaceholder) return null;
        if (svc.keyAttr) {
            const fromAttr = this.getToolAttr(svc.keyAttr);
            if (fromAttr) return fromAttr;
        }
        const substituted = substituteApiKeys(svc.keyPlaceholder);
        return substituted.startsWith('{') ? null : substituted;
    }

    private get availableServices(): IsoServiceDef[] {
        return ISO_SERVICES.filter(s => this.serviceHasKey(s));
    }

    private get activeService(): IsoServiceDef {
        const id = this.configuredService ?? this.serviceId;
        const svc = SERVICE_MAP.get(id);
        if (svc && this.serviceHasKey(svc)) return svc;
        return this.availableServices[0] ?? ISO_SERVICES[0];
    }

    /**
     * The travel mode actually used.
     *
     * Services do not share a mode vocabulary — OpenRouteService says
     * `driving-car` where Valhalla says `auto` — and the active service can
     * change without the reader touching the dropdown, because a service whose
     * key is missing falls back to one that has none. Reading the stored value
     * blindly would then send a mode the service has never heard of.
     */
    private get effectiveMode(): string {
        const modes = this.activeService.modes;
        return modes.some(m => m.value === this.mode) ? this.mode : modes[0].value;
    }

    private get showServiceDropdown(): boolean {
        return this.configuredService === null;
    }

    // ─── Lifecycle ────────────────────────────────────────────────────────────

    protected onMapAttached(adapter: IMap): void {
        super.onMapAttached(adapter);
        this.unsubClick = adapter.events.on('click', (e: ClickEvent) => this.handleMapClick(e));
    }

    protected onMapDetached(): void {
        this.unsubClick?.();
        this.unsubClick = null;
        this.adapter?.setCursor('');
        this.removeLayers();
        this.adapter?.removeMarker('webmapx-isochrone-center');
        super.onMapDetached();
    }

    private _escHandler: ((e: KeyboardEvent) => void) | null = null;

    protected onActivate(): void {
        this.createLayers();
        this.adapter?.setCursor('crosshair');
        this._escHandler = (e: KeyboardEvent) => { if (e.key === 'Escape') this.deactivate(); };
        document.addEventListener('keydown', this._escHandler);
    }

    protected onDeactivate(): void {
        document.removeEventListener('keydown', this._escHandler!);
        this._escHandler = null;
        this.adapter?.setCursor('');
        this.clearIsochrone();
        this.removeLayers();
    }

    protected onStateChanged(state: IMapState): void {
        if (!this.addedLayerId) return;
        if (this.addedLayerId in (state.mapLayers ?? {})) this.addedLayerSeen = true;
        else if (this.addedLayerSeen) this.addedLayerId = null; // removed from the legend
    }

    // ─── Layers ───────────────────────────────────────────────────────────────

    /**
     * The live preview layers, credited to whoever computed what they show.
     *
     * A source's attribution is read when the source is added and MapLibre
     * refuses a second source of the same id, so the credit cannot be edited in
     * place: the preview is rebuilt when — and only when — the credit changes,
     * which in practice is the first calculation and any change of service. It
     * follows the *drawn shape*, not the dropdown, since switching service
     * leaves the previous answer on the map until it is recalculated.
     */
    private createLayers(attribution: string | null = this.previewAttribution): void {
        if (this.layersCreated) return;
        this.previewAttribution = attribution;
        const emptyFc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
        this.dispatchEvent(new CustomEvent('webmapx-add-source', {
            detail: {
                id: ISO_SOURCE_ID,
                config: { type: 'geojson', data: emptyFc, ...(attribution ? { attribution } : {}) },
            },
            bubbles: true, composed: true,
        }));
        // The map adds a layer asynchronously, so a colour set straight after
        // this would reach a layer that does not exist yet and the preview would
        // come up in the default green. Rebuilt layers start in the current ramp.
        const colorMatch = this.contourColors;
        this.dispatchEvent(new CustomEvent('webmapx-add-layer', {
            detail: {
                id: ISO_FILL_ID, type: 'fill', source: ISO_SOURCE_ID,
                paint: { 'fill-color': colorMatch ?? 'rgba(120,198,121,0.4)', 'fill-opacity': 1 },
                metadata: { isToolLayer: true, hideFromLegend: true },
            },
            bubbles: true, composed: true,
        }));
        this.dispatchEvent(new CustomEvent('webmapx-add-layer', {
            detail: {
                id: ISO_LINE_ID, type: 'line', source: ISO_SOURCE_ID,
                paint: { 'line-color': colorMatch ?? 'rgba(120,198,121,0.8)', 'line-width': 1.5, 'line-opacity': 1 },
                metadata: { isToolLayer: true, hideFromLegend: true },
            },
            bubbles: true, composed: true,
        }));
        this.layersCreated = true;
    }

    private removeLayers(): void {
        if (!this.layersCreated) return;
        this.dispatchEvent(new CustomEvent('webmapx-remove-layer', { detail: ISO_LINE_ID, bubbles: true, composed: true }));
        this.dispatchEvent(new CustomEvent('webmapx-remove-layer', { detail: ISO_FILL_ID, bubbles: true, composed: true }));
        this.dispatchEvent(new CustomEvent('webmapx-remove-source', { detail: ISO_SOURCE_ID, bubbles: true, composed: true }));
        this.layersCreated = false;
    }

    private setData(fc: GeoJSON.FeatureCollection, sortedRanges?: number[]): void {
        this.currentFc = fc.features.length > 0 ? fc : null;
        this.addedLayerId = null;
        this.adapter?.getSource(ISO_SOURCE_ID)?.setData(fc);
        // Update live layer paint to use match expression for the new contour values
        if (sortedRanges && sortedRanges.length > 0) {
            const colorMatch = buildColorMatch(sortedRanges);
            this.contourColors = colorMatch;
            this.adapter?.updateLayerStyle(ISO_FILL_ID, ISO_FILL_ID, { 'fill-color': colorMatch });
            this.adapter?.updateLayerStyle(ISO_LINE_ID, ISO_LINE_ID, { 'line-color': colorMatch });
        }
    }

    private persistToMap(): string | null {
        if (!this.currentFc || !this.center) return null;
        const ranges = this.parseRanges();
        if (!ranges) return null;

        const id = `webmapx-iso-${Date.now()}`;
        const svc = this.activeService;
        const modeLabel = svc.modes.find(m => m.value === this.mode)?.label ?? this.mode;
        const rangeLabel = this.rangeType === 'time' ? 'min' : 'km';
        const label = `Isochrone ${modeLabel} · ${this.rangesInput.trim()} ${rangeLabel}`;
        const colorMatch = buildColorMatch(ranges);
        const created = new Date().toISOString();
        const abstract = [
            `<b>Service:</b> ${svc.label}`,
            `<b>Mode:</b> ${modeLabel}`,
            `<b>Range type:</b> ${this.rangeType === 'time' ? 'Time' : 'Distance'}`,
            `<b>Ranges:</b> ${ranges.join(', ')} ${rangeLabel}`,
            `<b>Center:</b> ${this.center[1].toFixed(6)}, ${this.center[0].toFixed(6)}`,
            `<b>Created:</b> ${created}`,
        ].join('<br>');

        // A full copy, not the live arrays. The persisted layer is meant to
        // outlive the panel that made it: sharing `currentFc.features` means the
        // next Calculate — which empties and refills that collection — reaches
        // into a layer the reader already saved, and the same holds for the
        // centre coordinate, which the marker's drag handler replaces in place.
        // Saving something that changes afterwards is worse than not saving it,
        // because nothing says it happened.
        const polygonFc: GeoJSON.FeatureCollection = deepCopy({ type: 'FeatureCollection', features: this.currentFc.features });
        const pointFc:   GeoJSON.FeatureCollection = deepCopy({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: this.center }, properties: { point_color: DATA_ROUTE } }],
        });
        const isoLabel = this.rangeType === 'time' ? 'Isochrones' : 'Isodistances';

        this.dispatchEvent(new CustomEvent('webmapx-add-layer', {
            detail: {
                id,
                type: 'style',
                version: 8,
                beforeLayerId: ISO_FILL_ID,
                metadata: { label, abstract, legendRole: 'overlay' },
                // What drew the shape, which is not necessarily what the
                // dropdown now says: switching service leaves the previous
                // answer on the map, and crediting the newly-selected service
                // for it would be a false statement about where it came from.
                attribution: this.previewAttribution ?? svc.attribution,
                sources: {
                    // The credit rides on the polygons, which are the part the
                    // service produced — the centre is the user's own click.
                    // `registerMapLayer` records the first geojson source as the
                    // layer's `sourceId`, and that is what the attribution
                    // control looks up for a layer the catalog has never heard
                    // of, so declaring it here is what makes it appear.
                    polygons: { type: 'geojson', data: polygonFc, attribution: this.previewAttribution ?? svc.attribution },
                    center:   { type: 'geojson', data: pointFc },
                },
                layers: [
                    {
                        id: `${id}-fill`, type: 'fill', source: 'polygons',
                        paint: { 'fill-color': colorMatch },
                        metadata: { label: isoLabel },
                    },
                    {
                        id: `${id}-line`, type: 'line', source: 'polygons',
                        paint: { 'line-color': colorMatch, 'line-width': 1.5, 'line-opacity': 0.8 },
                        metadata: { label: 'Isolines' },
                    },
                    {
                        id: `${id}-circle`, type: 'circle', source: 'center',
                        paint: { 'circle-color': ['get', 'point_color'], 'circle-radius': 6, 'circle-stroke-color': DATA_TOOL_HALO, 'circle-stroke-width': 2 },
                        metadata: { label: 'Center' },
                    },
                ],
            },
            bubbles: true, composed: true,
        }));
        return id;
    }

    private toggleMapLayer(): void {
        if (this.addedLayerId) {
            this.dispatchEvent(new CustomEvent('webmapx-remove-layer', { detail: this.addedLayerId, bubbles: true, composed: true }));
            this.addedLayerId = null;
            announce(this, 'Removed from the map');
            return;
        }
        this.addedLayerSeen = false;
        this.addedLayerId = this.persistToMap();
        if (this.addedLayerId) announce(this, 'Added to the map');
    }

    // ─── Interaction ──────────────────────────────────────────────────────────

    private handleMapClick(e: ClickEvent): void {
        if (!this.active) return;
        this.center = e.coords;
        this.adapter?.addMarker('webmapx-isochrone-center', e.coords, {
            color: DATA_ROUTE, draggable: true,
            onDragEnd: (ll) => { this.center = ll; },
        });
    }

    // ─── Service / mode switching ─────────────────────────────────────────────

    private onServiceChange(e: Event): void {
        const newId = (e.target as HTMLSelectElement).value;
        const newSvc = SERVICE_MAP.get(newId);
        if (!newSvc) return;
        const currentCategory = this.activeService.modes.find(m => m.value === this.mode)?.category;
        this.serviceId = newId;
        const match = currentCategory ? newSvc.modes.find(m => m.category === currentCategory) : undefined;
        this.mode = match?.value ?? newSvc.modes[0].value;
        this.error = null;
    }

    private onModeChange(e: Event): void {
        this.mode = (e.target as HTMLSelectElement).value;
    }

    private onRangeTypeChange(e: Event): void {
        this.rangeType = (e.target as HTMLSelectElement).value as RangeType;
        this.rangesInput = this.rangeType === 'time' ? '5, 10, 15, 20' : '1, 2, 5, 10';
    }

    // ─── Calculation ──────────────────────────────────────────────────────────

    private parseRanges(): number[] | null {
        const parts = this.rangesInput.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n) && n > 0);
        if (parts.length === 0) return null;
        return [...new Set(parts)].sort((a, b) => a - b);
    }

    /**
     * Asks the service, once, for the isochrone the form describes.
     *
     * Only ever reached from the Calculate button. The tool used to recalculate
     * whenever a field changed, which meant a service call for every keystroke
     * in the ranges box and for every mode a reader tried on the way to the one
     * they wanted — against a service that is either metered or a free server
     * with no quota anyone is accounting for. An isochrone is expensive enough
     * to be worth asking for on purpose.
     *
     * A request in flight blocks another: these calls take seconds, and two
     * answers arriving out of order would leave the map showing the older one
     * with no way to tell.
     */
    private async calculate(): Promise<void> {
        if (this.loading) return;
        if (!this.center) return;
        const ranges = this.parseRanges();
        if (!ranges) { this.error = 'Enter at least one valid range value.'; return; }

        const svc = this.activeService;
        const key = this.getApiKey(svc);

        this.loading = true;
        this.error = null;
        // The previous answer goes before the new question is asked. Leaving it
        // up would show a shape belonging to a mode or a range that is no longer
        // what the form says, for however long the service takes.
        this.setData({ type: 'FeatureCollection', features: [] });

        try {
            const fc = await svc.calculate(this.center, ranges, this.rangeType, this.effectiveMode, key);
            this.contourColors = buildColorMatch(ranges);
            this.creditPreviewTo(svc.attribution);
            this.setData(fc, ranges);
        } catch (err) {
            this.error = err instanceof Error ? err.message : 'Calculation failed';
            this.setData({ type: 'FeatureCollection', features: [] });
        } finally {
            this.loading = false;
        }
    }

    /** Rebuilds the preview layers when the credit they carry is no longer the right one. */
    private creditPreviewTo(attribution: string): void {
        if (this.previewAttribution === attribution) return;
        this.removeLayers();
        this.createLayers(attribution);
    }

    private clearIsochrone(): void {
        this.center = null;
        this.error = null;
        this.adapter?.removeMarker('webmapx-isochrone-center');
        this.setData({ type: 'FeatureCollection', features: [] });
    }

    // ─── Render ───────────────────────────────────────────────────────────────

    render(): TemplateResult {
        const svc = this.activeService;
        const rangeLabel = this.rangeType === 'time' ? 'minutes' : 'km';

        return html`
            ${this.center ? html`
                <div class="center-row">
                    <span class="dot"></span>
                    ${this.center[1].toFixed(5)}, ${this.center[0].toFixed(5)}
                    <sl-icon-button name="x-lg" label="Clear isochrone" style="margin-left:auto;" @click=${() => this.clearIsochrone()}></sl-icon-button>
                </div>` : nothing}

            ${this.showServiceDropdown ? html`
                <div class="field">
                    <sl-select id="iso-service" size="small" hoist label="Service" .value=${svc.id}
                        @sl-change=${(e: Event) => this.onServiceChange(e)}>
                        ${this.availableServices.map(s => html`<sl-option value=${s.id}>${s.label}</sl-option>`)}
                    </sl-select>
                </div>
            ` : nothing}

            <div class="row fields">
                <sl-select id="iso-mode" size="small" hoist label="Mode" .value=${this.effectiveMode}
                    @sl-change=${(e: Event) => this.onModeChange(e)}>
                    ${svc.modes.map(m => html`<sl-option value=${m.value}>${m.label}</sl-option>`)}
                </sl-select>
                <sl-select id="iso-range-type" size="small" hoist label="Range type" .value=${this.rangeType}
                    @sl-change=${(e: Event) => this.onRangeTypeChange(e)}>
                    <sl-option value="time">Time</sl-option>
                    <sl-option value="distance">Distance</sl-option>
                </sl-select>
            </div>

            <div class="field">
                <div class="row fields">
                    <sl-input id="iso-ranges" size="small" label="Ranges (${rangeLabel}, comma-separated)"
                        .value=${this.rangesInput}
                        @sl-input=${(e: Event) => { this.rangesInput = (e.target as HTMLInputElement).value; }}
                        placeholder="e.g. 5, 10, 15, 20"></sl-input>
                    <sl-button size="small" @click=${() => this.clearIsochrone()}><sl-icon slot="prefix" name="trash"></sl-icon>Clear</sl-button>
                </div>
            </div>

            <div class="row" style="margin-top:var(--webmapx-space-md, 0.75rem);">
                <!-- Disabled rather than hidden: the button is where the reader looks for
                     what to do next, and a missing one reads as a broken panel. -->
                <sl-button
                    class="calculate main-action"
                    size="small"
                    variant="primary"
                    ?disabled=${!this.center || this.loading}
                    title=${this.center ? 'Ask the service for this isochrone' : 'Click the map to set a centre point first'}
                    @click=${() => void this.calculate()}
                ><sl-icon slot="prefix" name="calculator"></sl-icon>${this.loading ? 'Calculating…' : 'Calculate isochrone'}</sl-button>
            </div>

            ${this.loading ? html`<div class="row"><span class="spinner"></span> Calculating…</div>` : nothing}
            ${this.error ? html`<div class="error">⚠ ${this.error}</div>` : nothing}

            ${this.currentFc && !this.loading ? html`
                <div class="row" style="margin-top:var(--webmapx-space-md, 0.75rem);">
                    ${addToMapButton({ added: this.addedLayerId !== null, onClick: () => this.toggleMapLayer() })}
                </div>
            ` : nothing}
        `;
    }
}
