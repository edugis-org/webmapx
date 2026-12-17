/**
 * Map sheets drawn as one layer: a collection whose data is one COG per STAC item, with the items
 * listed in a GeoParquet (stac-geoparquet, Portolan's `collection-mirror`).
 *
 * The list is read once; a tile is then made from the sheets that lie under it, each warped from
 * its own projection. Nothing is opened that is not in view. Zoomed out that would be every file
 * at once, so the sheets are drawn from the zoom where one is `SHEET_PIXELS` wide.
 *
 * Imported dynamically: geotiff and hyparquet are not small.
 */
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetMetadataAsync, parquetReadObjects, parquetSchema } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { openCog } from './cog-file';
import { mercatorExtent, warpTile } from './reproject-tile';

export interface MosaicSheet { title: string; url: string; bbox: [number, number, number, number] }
export interface Mosaic {
    sheets: MosaicSheet[];
    /** WGS84 [west, south, east, north] of all sheets. */
    bounds: [number, number, number, number];
    /** The zoom (512-px world tiles, as the map counts) from which the sheets are drawn. */
    switchZoom: number;
}

/** About 80 sheets in a 1280 × 800 map. */
const SHEET_PIXELS = 96;

const mosaics = new Map<string, Promise<Mosaic>>();

/** Reads the list. Rejects when it is not a set of sheets that lie side by side. */
export function openMosaic(listUrl: string, asset: string): Promise<Mosaic> {
    const key = `${listUrl}#${asset}`;
    let mosaic = mosaics.get(key);
    if (!mosaic) {
        mosaic = read(listUrl, asset);
        mosaics.set(key, mosaic);
        mosaic.catch(() => mosaics.delete(key));
    }
    return mosaic;
}

async function read(listUrl: string, asset: string): Promise<Mosaic> {
    const file = cachedAsyncBuffer(await asyncBufferFromUrl({ url: listUrl }));
    const metadata = await parquetMetadataAsync(file);
    const names = parquetSchema(metadata).children.map((c) => c.element.name);
    if (!names.includes('assets') || !names.includes('bbox')) throw new Error('the list of sheets has no assets or bbox column');
    const columns = ['id', 'title', 'bbox', 'assets'].filter((name) => names.includes(name));
    const rows = await parquetReadObjects({ file, metadata, compressors, columns }) as Record<string, any>[];
    return mosaicOf(rows, listUrl, asset);
}

/** The sheets in the rows of a stac-geoparquet list at `listUrl`. */
export function mosaicOf(rows: Record<string, any>[], listUrl: string, asset: string): Mosaic {
    const sheets = rows.flatMap((row): MosaicSheet[] => {
        const href = row.assets?.[asset]?.href;
        const b = row.bbox;
        const bbox = b && [b.xmin, b.ymin, b.xmax, b.ymax].map(Number);
        if (typeof href !== 'string' || !bbox?.every(Number.isFinite) || bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) return [];
        const url = URL.canParse(href, listUrl) ? new URL(href, listUrl).href : '';
        return /^https?:/.test(url) ? [{ title: String(row.title ?? row.id ?? ''), url, bbox: bbox as MosaicSheet['bbox'] }] : [];
    });
    if (!sheets.length) throw new Error('the list names no sheets');
    if (isStack(sheets)) throw new Error('the files lie on top of each other, not side by side');
    const widths = sheets.map((s) => s.bbox[2] - s.bbox[0]).sort((a, b) => a - b);
    const width = widths[widths.length >> 1];
    const edge = (i: number, pick: (a: number, b: number) => number) => sheets.reduce((v, s) => pick(v, s.bbox[i]), sheets[0].bbox[i]);
    return {
        sheets,
        bounds: [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)],
        switchZoom: Math.max(0, Math.ceil(2 * Math.log2((SHEET_PIXELS * 360) / (512 * width))) / 2),
    };
}

/** A year or a return period per file: the middle of most files lies in another one as well. */
function isStack(sheets: MosaicSheet[]): boolean {
    const sample = sheets.filter((_, i) => i % Math.ceil(sheets.length / 50) === 0);
    const covered = sample.filter((s) => {
        const [x, y] = [(s.bbox[0] + s.bbox[2]) / 2, (s.bbox[1] + s.bbox[3]) / 2];
        return sheets.some((o) => o !== s && sheetHas(o, x, y));
    });
    return covered.length > sample.length / 2;
}

const sheetHas = ({ bbox }: MosaicSheet, lng: number, lat: number): boolean =>
    lng >= bbox[0] && lng <= bbox[2] && lat >= bbox[1] && lat <= bbox[3];

/** The sheets at a place, in the order they are drawn: the first is on top. */
export const sheetsAt = (mosaic: Mosaic, lng: number, lat: number): MosaicSheet[] => mosaic.sheets.filter((s) => sheetHas(s, lng, lat));

/** Zoom range as 256-px tiles; the finest one from the first sheet, as sheets of one set share their resolution. */
export async function mosaicZooms(mosaic: Mosaic): Promise<{ minzoom: number; maxzoom: number }> {
    const minzoom = Math.round(mosaic.switchZoom + 1);
    const { maxzoom } = mercatorExtent(await openCog(mosaic.sheets[0].url));
    return { minzoom, maxzoom: Math.max(minzoom, maxzoom) };
}

/** One 256-px Web Mercator tile; null when no sheet has anything there. */
export async function mosaicTile(mosaic: Mosaic, z: number, x: number, y: number): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    const n = 2 ** z;
    const latitude = (row: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI;
    const [west, east, north, south] = [(x / n) * 360 - 180, ((x + 1) / n) * 360 - 180, latitude(y), latitude(y + 1)];
    const under = mosaic.sheets.filter(({ bbox }) => bbox[0] < east && bbox[2] > west && bbox[1] < north && bbox[3] > south);
    const read = await Promise.allSettled(under.map(async (sheet) => warpTile(await openCog(sheet.url), undefined, z, x, y)));
    // One sheet that cannot be read leaves a hole; none at all is an error, so that the tile is asked again.
    const failed = read.find((r) => r.status === 'rejected');
    if (failed && read.every((r) => r.status === 'rejected')) throw failed.reason;
    if (failed) console.warn('[webmapx] a map sheet could not be read', failed.reason);
    const layers = read.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
    if (layers.length < 2) return layers[0] ?? null;
    // Neighbours overlap by a pixel or so; the more opaque one wins, so that no seam shows.
    const [out, ...others] = layers;
    for (const other of others) {
        for (let i = 0; i < out.length; i += 4) {
            if (other[i + 3] > out[i + 3]) out.set(other.subarray(i, i + 4), i);
        }
    }
    return out;
}
