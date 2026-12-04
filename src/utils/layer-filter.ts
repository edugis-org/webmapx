/**
 * A viewer's attribute filter on a layer, as a MapLibre filter expression.
 *
 * It is put *on top of* whatever filter a sublayer already has: the sublayer
 * ends up with `["all", <its own filter>, <the viewer's>]`, so a layer that
 * only draws motorways still only draws motorways. Taking the filter away
 * again finds that shape and leaves the sublayer's own filter behind, so
 * nothing has to be remembered beside the layer.
 */
import { convertFilter } from '@maplibre/maplibre-gl-style-spec';
import { matchesFilter } from './maplibre-expression-evaluator';

export type FieldKind = 'string' | 'number' | 'boolean' | 'mixed';

export type FilterOperator =
    | '==' | '!=' | '<' | '<=' | '>' | '>='
    | 'contains' | '!contains' | 'startsWith' | 'endsWith'
    | 'null' | '!null';

export interface FilterCondition {
    field: string;
    kind: FieldKind;
    operator: FilterOperator;
    /** As typed; read as a number or a boolean when the field holds those. */
    value: string;
}

export interface LayerFilter {
    /** Whether a feature has to meet all conditions, or any one of them. */
    match: 'all' | 'any';
    conditions: FilterCondition[];
    /** The tile sublayer the fields belong to; unset, the filter is for every sublayer. */
    sourceLayer?: string;
}

export type SubLayer = Record<string, unknown>;

export const OPERATOR_LABELS: Readonly<Record<FilterOperator, string>> = {
    '==': 'is',
    '!=': 'is not',
    '<': 'is less than',
    '<=': 'is at most',
    '>': 'is more than',
    '>=': 'is at least',
    contains: 'contains',
    '!contains': 'does not contain',
    startsWith: 'starts with',
    endsWith: 'ends with',
    null: 'has no value',
    '!null': 'has a value',
};

const TEXT: FilterOperator[] = ['==', '!=', 'contains', '!contains', 'startsWith', 'endsWith', 'null', '!null'];
const NUMERIC: FilterOperator[] = ['==', '!=', '<', '<=', '>', '>=', 'null', '!null'];

export function operatorsFor(kind: FieldKind): FilterOperator[] {
    if (kind === 'number') return NUMERIC;
    if (kind === 'boolean') return ['==', '!=', 'null', '!null'];
    if (kind === 'string') return TEXT;
    return ['==', '!=', '<', '<=', '>', '>=', 'contains', '!contains', 'startsWith', 'endsWith', 'null', '!null'];
}

export function needsValue(operator: FilterOperator): boolean {
    return operator !== 'null' && operator !== '!null';
}

/** Whether the condition is filled in far enough to filter by. */
export function isComplete(condition: FilterCondition): boolean {
    if (!condition.field) return false;
    if (!needsValue(condition.operator)) return true;
    const value = condition.value.trim();
    if (value === '') return false;
    if (isOrder(condition.operator) || condition.kind === 'number') return Number.isFinite(Number(value));
    return true;
}

function isOrder(operator: FilterOperator): boolean {
    return operator === '<' || operator === '<=' || operator === '>' || operator === '>=';
}

export function conditionExpression(condition: FilterCondition): unknown[] {
    const { field, kind, operator } = condition;
    const raw = ['get', field];
    // A missing attribute and a null one read the same: ["get"] gives null.
    if (operator === 'null') return ['==', raw, null];
    if (operator === '!null') return ['!=', raw, null];

    const text = condition.value.trim();
    if (isOrder(operator) || (kind === 'number' && (operator === '==' || operator === '!='))) {
        // Number("") and Number(null) are 0, so an empty value would count as
        // zero; and text that is no number has to fail the test rather than
        // raise an error, hence a fallback on the failing side of it.
        const fallback = operator === '<' || operator === '<=' ? Number.MAX_VALUE : -Number.MAX_VALUE;
        return ['all',
            ['!=', ['to-string', raw], ''],
            [operator, ['to-number', raw, fallback], Number(text)]];
    }
    if (kind === 'boolean') return [operator, raw, text.toLowerCase() === 'true'];

    const value = text.toLowerCase();
    const lower = ['downcase', ['to-string', raw]];
    switch (operator) {
        case 'contains': return ['in', value, lower];
        case '!contains': return ['!', ['in', value, lower]];
        case 'startsWith': return ['==', ['slice', lower, 0, value.length], value];
        case 'endsWith': return ['all',
            ['>=', ['length', lower], value.length],
            ['==', ['slice', lower, ['-', ['length', lower], value.length]], value]];
        default: return [operator, lower, value];
    }
}

/** The whole filter as one expression; null when no condition is filled in. */
export function filterExpression(filter: LayerFilter): unknown[] | null {
    const parts = filter.conditions.filter(isComplete).map(conditionExpression);
    return parts.length === 0 ? null : [filter.match, ...parts];
}

function same(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/** A filter's own part and whether `user` sits on top of it. */
function split(filter: unknown, user: unknown[] | null): { own: unknown; has: boolean } {
    if (!user) return { own: filter, has: false };
    if (same(filter, user)) return { own: undefined, has: true };
    if (Array.isArray(filter) && filter[0] === 'all' && filter.length === 3 && same(filter[2], user)) {
        return { own: filter[1], has: true };
    }
    return { own: filter, has: false };
}

function concerns(sub: SubLayer, filter: LayerFilter): boolean {
    return !filter.sourceLayer || sub['source-layer'] === filter.sourceLayer;
}

/** Whether these sublayers draw with `filter` on top. */
export function carriesFilter(sublayers: SubLayer[], filter: LayerFilter): boolean {
    const user = filterExpression(filter);
    return user !== null && sublayers.some((sub) => concerns(sub, filter) && split(sub.filter, user).has);
}

/** The sublayers with `previous` taken off and `next` put on. */
export function replaceFilter(sublayers: SubLayer[], previous: LayerFilter | null, next: LayerFilter | null): SubLayer[] {
    const before = previous ? filterExpression(previous) : null;
    const after = next ? filterExpression(next) : null;
    return sublayers.map((sub) => {
        const { own } = previous && concerns(sub, previous) ? split(sub.filter, before) : { own: sub.filter };
        const { filter: _filter, ...rest } = sub;
        if (!after || !next || !concerns(sub, next)) return own === undefined ? rest : { ...rest, filter: own };
        // One old-style part makes MapLibre read the whole "all" the old way,
        // and the viewer's expression would be misread.
        const base = Array.isArray(own) ? convertFilter(own as never) : own;
        return { ...rest, filter: base === undefined ? after : ['all', base, after] };
    });
}

export interface FilterField {
    name: string;
    kind: FieldKind;
    /** Distinct values to suggest, when there are few enough to choose from. */
    values: string[];
}

const MAX_SUGGESTIONS = 200;

/** The attributes these features carry, and what kind of values they hold. */
export function fieldsOf(features: Array<{ properties?: Record<string, unknown> | null }>): FilterField[] {
    const kinds = new Map<string, FieldKind | null>();
    const values = new Map<string, Set<string>>();
    for (const feature of features) {
        for (const [name, value] of Object.entries(feature.properties ?? {})) {
            if (!kinds.has(name)) kinds.set(name, null);
            if (value === null || value === undefined) continue;
            const type = typeof value;
            const kind: FieldKind = type === 'number' || type === 'boolean' || type === 'string' ? type : 'mixed';
            const known = kinds.get(name);
            kinds.set(name, !known || known === kind ? kind : 'mixed');
            if (type === 'object') continue;
            const set = values.get(name) ?? new Set<string>();
            values.set(name, set);
            if (set.size <= MAX_SUGGESTIONS) set.add(String(value));
        }
    }
    return [...kinds].map(([name, kind]) => {
        const set = values.get(name);
        const list = set && set.size <= MAX_SUGGESTIONS ? [...set] : [];
        list.sort((a, b) => kind === 'number' ? Number(a) - Number(b) : a.localeCompare(b));
        return { name, kind: kind ?? 'mixed', values: list };
    });
}

/** A filter as a permalink carries it, read back; null when it is not one. */
export function readFilter(raw: unknown): LayerFilter | null {
    const doc = raw as Partial<LayerFilter> | null;
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.conditions)) return null;
    const conditions = doc.conditions.filter((c): c is FilterCondition =>
        !!c && typeof c.field === 'string' && typeof c.value === 'string'
        && ['string', 'number', 'boolean', 'mixed'].includes(c.kind) && c.operator in OPERATOR_LABELS
        && isComplete(c));
    if (conditions.length === 0) return null;
    return {
        match: doc.match === 'any' ? 'any' : 'all',
        conditions: conditions.map(({ field, kind, operator, value }) => ({ field, kind, operator, value })),
        ...(typeof doc.sourceLayer === 'string' ? { sourceLayer: doc.sourceLayer } : {}),
    };
}

/** A filter in words, for the legend: `name is Egypt and pop is more than 5`. */
export function describeFilter(filter: LayerFilter): string {
    return filter.conditions.filter(isComplete).map((c) => {
        const op = OPERATOR_LABELS[c.operator];
        return needsValue(c.operator) ? `${c.field} ${op} ${c.value.trim()}` : `${c.field} ${op}`;
    }).join(filter.match === 'all' ? ' and ' : ' or ');
}

/** The features of a collection that pass `filter`; the collection itself when nothing is filled in. */
export function filterCollection(collection: GeoJSON.FeatureCollection, filter: LayerFilter): GeoJSON.FeatureCollection {
    const expression = filterExpression(filter);
    if (!expression) return collection;
    return { ...collection, features: collection.features.filter((f) => matchesFilter(expression, f as never)) };
}

/** One source a layer draws from: the key its sublayers name it by, and the id the engine knows it under. */
export interface LayerSourceRef {
    key: string;
    engineId: string;
}

/**
 * The sources a layer draws from. A composite's sources are its own and
 * registered as `<layerId>:<key>`; a plain layer names a source by id, which
 * another layer may name too.
 */
export function layerSourceRefs(layerId: string, entry: Record<string, unknown> | undefined): LayerSourceRef[] {
    const sublayers = Array.isArray(entry?.sublayers) ? entry!.sublayers as Array<Record<string, unknown>> : [];
    if (sublayers.length > 0) {
        const keys = new Set(sublayers.map((sub) => sub.source).filter((s): s is string => typeof s === 'string'));
        return [...keys].map((key) => ({ key, engineId: `${layerId}:${key}` }));
    }
    return typeof entry?.sourceId === 'string' ? [{ key: entry.sourceId, engineId: entry.sourceId }] : [];
}

/** Whether a layer other than `layerId` draws from this source too. */
export function sourceSharedWith(engineId: string, layerId: string, mapLayers: Record<string, Record<string, unknown>>): boolean {
    return Object.entries(mapLayers).some(([id, entry]) =>
        id !== layerId && layerSourceRefs(id, entry).some((ref) => ref.engineId === engineId));
}

/** What the filter tool keeps per layer: the filter, and how it was applied. */
export interface AppliedFilter {
    filter: LayerFilter;
    /**
     * `layer`: a new layer holding what passes (`from` names the original).
     * `data`: the layer's own GeoJSON was cut down to what passes.
     * `render`: a tiled layer draws through the filter; its tiles hold the rest.
     */
    mode: 'layer' | 'data' | 'render';
    from?: string;
}

/** An applied filter as a permalink carries it, read back; null when it is not one. */
export function readAppliedFilter(raw: unknown): AppliedFilter | null {
    const doc = raw as { filter?: unknown; mode?: unknown; from?: unknown } | null;
    const filter = readFilter(doc?.filter);
    if (!doc || !filter) return null;
    if (doc.mode === 'layer') return typeof doc.from === 'string' ? { filter, mode: 'layer', from: doc.from } : null;
    return { filter, mode: doc.mode === 'data' ? 'data' : 'render' };
}
