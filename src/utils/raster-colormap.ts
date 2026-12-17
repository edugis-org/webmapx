/**
 * Colours by value for a raster with measured or classified values: what a COG is drawn with
 * besides "as the image it is".
 *
 * The shape is the colormap object of the STAC render extension's draft, which PolderGIS writes
 * as `pg:renders` (its ADR 0015): `match` (exactly this value), `step` (from a value up to the
 * next) or `interpolate` (blended between the values). The released extension (2.0.0) has
 * `colormap`, `colormap_name` and `rescale` instead; those are translated to the same shape here,
 * so every engine, and the legend, has one thing to follow.
 *
 * Pure: no DOM, no fetching.
 */

export type Rgba = [number, number, number, number];
export interface ColormapStop { value: number; color: string; title?: string }
export interface Colormap { type: 'interpolate' | 'step' | 'match'; stops: ColormapStop[] }

/** How one band of a COG is coloured. */
export interface RasterRender extends Colormap {
    /** 1-based band holding the values; 1 when absent. */
    band?: number;
    /** A value to leave transparent, besides the nodata value in the file. */
    nodata?: number;
    /** The stops are values as stored; otherwise the file's scale and offset are applied first. */
    stored?: boolean;
}

/** A way to draw a raster collection, as its publisher names it. */
export interface NamedRasterRender {
    key: string; title: string; isDefault: boolean; render: RasterRender;
    /** The file it colours, when that is not the raster's main one, and its projection. */
    file?: { href: string; crs?: string };
}

type Json = Record<string, unknown>;
const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** More classes than this is not a legend but a picture; the rest is dropped. */
export const MAX_STOPS = 256;
/** At or below this a first `step` means "no lower bound" (the lowest Float32 value). */
const LOWEST = -3.4e38;

/** `#rgb`, `#rrggbb` or `#rrggbbaa` as four bytes; undefined for anything else. */
export function parseHexColor(color: unknown): Rgba | undefined {
    if (typeof color !== 'string') return undefined;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim())?.[1];
    if (!hex) return undefined;
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    const [r, g, b, a = 255] = (full.match(/../g) ?? []).map((pair) => parseInt(pair, 16));
    return [r, g, b, a];
}

function hexColor(value: unknown): string | undefined {
    if (Array.isArray(value)) {
        if (value.length < 3 || !value.every(finite)) return undefined;
        const bytes = (value as number[]).slice(0, 4).map((n) => Math.round(Math.min(255, Math.max(0, n))));
        return `#${(bytes[3] === 255 ? bytes.slice(0, 3) : bytes).map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    }
    return parseHexColor(value) ? (value as string).trim() : undefined;
}

/** Checked and sorted by value; undefined when there is nothing to colour with. Input is a catalog's, not ours. */
export function cleanColormap(value: unknown): Colormap | undefined {
    if (!isRecord(value) || !['interpolate', 'step', 'match'].includes(value.type as string) || !Array.isArray(value.stops)) return undefined;
    const seen = new Set<number>();
    const stops: ColormapStop[] = [];
    for (const stop of value.stops) {
        if (!isRecord(stop) || !finite(stop.value) || seen.has(stop.value)) continue;
        const color = hexColor(stop.color);
        if (!color) continue;
        seen.add(stop.value);
        stops.push({ value: stop.value, color, ...(typeof stop.title === 'string' && stop.title.trim() ? { title: stop.title.trim() } : {}) });
    }
    stops.sort((a, b) => a.value - b.value);
    return stops.length ? { type: value.type as Colormap['type'], stops: stops.slice(0, MAX_STOPS) } : undefined;
}

/** A render as it stands in a `#colormap:` fragment or a config; undefined when it is not one. */
export function cleanRender(value: unknown): RasterRender | undefined {
    const map = cleanColormap(value);
    if (!map || !isRecord(value)) return undefined;
    return {
        ...map,
        ...(Number.isInteger(value.band) && (value.band as number) > 1 ? { band: value.band as number } : {}),
        ...(finite(value.nodata) ? { nodata: value.nodata } : {}),
        ...(value.stored === true ? { stored: true } : {}),
    };
}

const CLEAR: Rgba = [0, 0, 0, 0];

/** The colour of a value. Not a listed value (`match`), below the first stop (`step`) or not a number: transparent. */
export function valueColorer(map: Colormap): (value: number) => Rgba {
    const values = map.stops.map((s) => s.value);
    const colors = map.stops.map((s) => parseHexColor(s.color) ?? CLEAR);
    if (map.type === 'match') {
        const exact = new Map(values.map((v, i) => [v, colors[i]]));
        // A class 0.1 in a Float32 band comes back as 0.10000000149…
        const single = new Map(values.map((v, i) => [Math.fround(v), colors[i]]));
        return (v) => exact.get(v) ?? single.get(v) ?? CLEAR;
    }
    /** Index of the last stop at or below `v`, or -1. */
    const at = (v: number): number => {
        let lo = 0;
        let hi = values.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (values[mid] <= v) lo = mid + 1;
            else hi = mid;
        }
        return lo - 1;
    };
    if (map.type === 'step') return (v) => (Number.isNaN(v) ? CLEAR : colors[at(v)] ?? CLEAR);
    return (v) => {
        if (Number.isNaN(v)) return CLEAR;
        const i = at(v);
        if (i < 0) return colors[0];
        if (i === values.length - 1) return colors[i];
        const f = (v - values[i]) / (values[i + 1] - values[i]);
        return colors[i].map((c, k) => c + (colors[i + 1][k] - c) * f) as Rgba;
    };
}

const short = (v: number): string => String(Number(v.toPrecision(7)));

function stopLabel(map: Colormap, i: number): string {
    const stop = map.stops[i];
    const next = map.stops[i + 1]?.value;
    return stop.title ?? (map.type !== 'step' ? short(stop.value)
        : next === undefined ? (stop.value <= LOWEST ? '' : `≥ ${short(stop.value)}`)
        : stop.value <= LOWEST ? `< ${short(next)}` : `${short(stop.value)} – ${short(next)}`);
}

/**
 * Legend rows of a classed colormap: the publisher's title, else the value or the range. A
 * transparent class without a title is only a gap between the others and gets no row.
 */
export function colormapLegend(map: Colormap): { label: string; color: string }[] {
    return map.stops.flatMap((stop, i) => {
        const visible = (parseHexColor(stop.color)?.[3] ?? 0) > 0;
        if (!stop.title && !visible) return [];
        return [{ label: stopLabel(map, i), color: stop.color }];
    });
}

/** The class a value falls in, as the legend names it; undefined for a ramp, and for a class that is named by its value alone. */
export function colormapClass(map: Colormap, value: number): string | undefined {
    if (map.type === 'interpolate') return undefined;
    const i = map.type === 'match'
        ? map.stops.findIndex((s) => s.value === value || Math.fround(s.value) === Math.fround(value))
        : map.stops.filter((s) => s.value <= value).length - 1;
    const stop = map.stops[i];
    if (!stop || (!stop.title && (map.type === 'match' || !parseHexColor(stop.color)?.[3]))) return undefined;
    return stopLabel(map, i) || undefined;
}

/** Colour ramps the released render extension refers to by name (matplotlib and ColorBrewer), low to high. */
const NAMED: Record<string, string> = {
    viridis: '440154 482878 3e4989 31688e 26828e 1f9e89 35b779 6ece58 b5de2b fde725',
    plasma: '0d0887 46039f 7201a8 9c179e bd3786 d8576b ed7953 fb9f3a fdca26 f0f921',
    inferno: '000004 1b0c41 4a0c6b 781c6d a52c60 cf4446 ed6925 fb9b06 f7d13d fcffa4',
    magma: '000004 180f3d 440f76 721f81 9e2f7f cd4071 f1605d fd9668 feca8d fcfdbf',
    cividis: '00224e 123570 3b496c 575d6d 707173 8a8678 a59c74 c3b369 e1cc55 fee838',
    gray: '000000 ffffff',
    blues: 'f7fbff deebf7 c6dbef 9ecae1 6baed6 4292c6 2171b5 08519c 08306b',
    greens: 'f7fcf5 e5f5e0 c7e9c0 a1d99b 74c476 41ab5d 238b45 006d2c 00441b',
    reds: 'fff5f0 fee0d2 fcbba1 fc9272 fb6a4a ef3b2c cb181d a50f15 67000d',
    oranges: 'fff5eb fee6ce fdd0a2 fdae6b fd8d3c f16913 d94801 a63603 7f2704',
    purples: 'fcfbfd efedf5 dadaeb bcbddc 9e9ac8 807dba 6a51a3 54278f 3f007d',
    ylgn: 'ffffe5 f7fcb9 d9f0a3 addd8e 78c679 41ab5d 238443 006837 004529',
    ylorbr: 'ffffe5 fff7bc fee391 fec44f fe9929 ec7014 cc4c02 993404 662506',
    piyg: '8e0152 c51b7d de77ae f1b6da fde0ef f7f7f7 e6f5d0 b8e186 7fbc41 4d9221 276419',
    brbg: '543005 8c510a bf812d dfc27d f6e8c3 f5f5f5 c7eae5 80cdc1 35978f 01665e 003c30',
    ylgnbu: 'ffffd9 edf8b1 c7e9b4 7fcdbb 41b6c4 1d91c0 225ea8 253494 081d58',
    ylorrd: 'ffffcc ffeda0 fed976 feb24c fd8d3c fc4e2a e31a1c bd0026 800026',
    rdylgn: 'a50026 d73027 f46d43 fdae61 fee08b ffffbf d9ef8b a6d96a 66bd63 1a9850 006837',
    rdylbu: 'a50026 d73027 f46d43 fdae61 fee090 ffffbf e0f3f8 abd9e9 74add1 4575b4 313695',
    rdbu: '67001f b2182b d6604d f4a582 fddbc7 f7f7f7 d1e5f0 92c5de 4393c3 2166ac 053061',
    spectral: '9e0142 d53e4f f46d43 fdae61 fee08b ffffbf e6f598 abdda4 66c2a5 3288bd 5e4fa2',
};

/** A named ramp stretched between two values; `from` above `to` reverses it, as `rescale: [[50, 0]]` does. An unknown name gives grey. */
export function rampBetween(name: string | undefined, from: number, to: number): Colormap | undefined {
    if (!finite(from) || !finite(to) || from === to) return undefined;
    const key = (name ?? 'gray').toLowerCase();
    const reversed = key.endsWith('_r');
    const colors = (NAMED[reversed ? key.slice(0, -2) : key] ?? NAMED.gray).split(' ').map((c) => `#${c}`);
    if (reversed) colors.reverse();
    const stops = colors.map((color, i) => ({ value: from + ((to - from) * i) / (colors.length - 1), color }));
    return cleanColormap({ type: 'interpolate', stops });
}

const sameRange = (v: unknown): [number, number] | undefined => {
    const pair = Array.isArray(v) && Array.isArray(v[0]) ? v[0] : v;
    return Array.isArray(pair) && pair.length === 2 && pair.every(finite) ? (pair as [number, number]) : undefined;
};

/** One entry of the released extension's `renders`; undefined when it is not one band coloured by value. */
function standardRender(value: Json): RasterRender | undefined {
    if (value.expression !== undefined) return undefined;
    const bands = Array.isArray(value.bidx) ? value.bidx : [1];
    if (bands.length !== 1) return undefined;
    let map: Colormap | undefined;
    if (isRecord(value.colormap)) {
        map = cleanColormap({ type: 'match', stops: Object.entries(value.colormap).map(([v, color]) => ({ value: Number(v), color })) });
    } else if (Array.isArray(value.colormap)) {
        // Intervals: [[[from, to], colour], …]. A gap between two is transparent.
        const stops: { value: number; color: unknown }[] = [];
        const intervals = value.colormap.filter((e): e is [[number, number], unknown] => Array.isArray(e) && !!sameRange(e[0])).sort((a, b) => a[0][0] - b[0][0]);
        intervals.forEach(([[from, to], color], i) => {
            stops.push({ value: from, color });
            if (intervals[i + 1]?.[0][0] !== to) stops.push({ value: to, color: '#00000000' });
        });
        map = cleanColormap({ type: 'step', stops });
    } else {
        const range = sameRange(value.rescale);
        map = range && rampBetween(typeof value.colormap_name === 'string' ? value.colormap_name : undefined, range[0], range[1]);
    }
    return map && cleanRender({ ...map, band: bands[0], nodata: value.nodata, stored: true });
}

/** Whether an entry is about the collection's data file (asset `data`), and not about an overview or an item's asset. */
const aboutData = (entry: Json, dataKey: string): boolean => !Array.isArray(entry.assets) || entry.assets.includes(dataKey);

/**
 * The ways a collection says its raster can be coloured, the default first: `pg:renders`, else
 * the classes of the classification extension, else the released `renders`.
 */
export function collectionRenders(collection: Json, dataKey: string, data: Json): NamedRasterRender[] {
    const list = (entries: unknown, read: (entry: Json) => RasterRender | undefined): NamedRasterRender[] =>
        Object.entries(isRecord(entries) ? entries : {}).flatMap(([key, entry]) => {
            const render = isRecord(entry) && aboutData(entry, dataKey) ? read(entry) : undefined;
            if (!render) return [];
            const title = typeof (entry as Json).title === 'string' && (entry as Json).title ? (entry as Json).title as string : key;
            return [{ key, title, isDefault: (entry as Json).default === true, render }];
        });

    const own = list(collection['pg:renders'], (entry) => cleanRender(entry.colormap));
    if (own.length) return own.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));

    const standard = list(collection.renders, standardRender);
    const band = Array.isArray(data.bands) && isRecord(data.bands[0]) ? data.bands[0] : {};
    const classes = data['classification:classes'] ?? band['classification:classes'];
    const colors = Array.isArray(classes) ? cleanRender({
        type: 'match',
        stops: classes.filter(isRecord).filter((c) => c.nodata !== true && typeof c.color_hint === 'string')
            .map((c) => ({ value: c.value, color: `#${c.color_hint}`, title: c.title ?? c.description ?? c.name })),
        stored: true,
    }) : undefined;
    const classed = colors ? [{ key: 'classes', title: 'Classes', isDefault: true, render: colors }] : [];
    const all = [...classed, ...standard];
    return all.map((r, i) => ({ ...r, isDefault: i === 0 }));
}
