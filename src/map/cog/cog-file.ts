/**
 * A COG read for its values: the header once per file, then windows of one band, coloured by a
 * `RasterRender`. Both engines use it for `#colormap:` urls, so they show the same colours; a
 * COG drawn as the image it is goes through maplibre-cog-protocol or OpenLayers' own source.
 *
 * Imported dynamically: geotiff is not small.
 */
import { fromUrl, Pool, type GeoTIFFImage } from 'geotiff';
import './zstd';
import { valueColorer, type RasterRender } from '../../utils/raster-colormap';

export interface CogLevel {
    image: GeoTIFFImage;
    width: number;
    height: number;
    /** Map units per pixel, in the file's CRS. */
    resolution: [number, number];
}

export interface CogFile {
    /** `EPSG:…`, or null when the file does not say. */
    crs: string | null;
    /** [west, south, east, north] in the file's CRS. */
    bbox: [number, number, number, number];
    /** The full image first, then its overviews. */
    levels: CogLevel[];
    nodata?: number;
    /** 0-based index of the alpha sample, when there is one. */
    alpha?: number;
}

/** What geotiff.js reports for user-defined CRSs: no EPSG code. */
const USER_DEFINED = 32767;
const files = new Map<string, Promise<CogFile>>();
let pool: Pool | null = null;

/** The workers that decompress; none in Node (the unit tests), which idle workers would keep from exiting. */
function workers(): { pool?: Pool } {
    if (typeof Worker === 'undefined') return {};
    pool ??= new Pool(Math.min(8, navigator.hardwareConcurrency || 2), () => new Worker(new URL('../../workers/cog-decode.worker.ts', import.meta.url), { type: 'module' }));
    return { pool };
}

export function openCog(url: string): Promise<CogFile> {
    let file = files.get(url);
    if (!file) {
        file = read(url);
        files.set(url, file);
        // A failed read says something about this moment, not about the file.
        file.catch(() => files.delete(url));
    }
    return file;
}

async function read(url: string): Promise<CogFile> {
    const tiff = await fromUrl(url);
    const first = await tiff.getImage();
    const bbox = first.getBoundingBox() as CogFile['bbox'];
    const levels: CogLevel[] = [];
    const count = await tiff.getImageCount();
    for (let i = 0; i < count; i++) {
        const image = await tiff.getImage(i);
        if (((image.fileDirectory.NewSubfileType as number | undefined) ?? 0) & 4) continue; // a mask
        const width = image.getWidth();
        const height = image.getHeight();
        levels.push({ image, width, height, resolution: [(bbox[2] - bbox[0]) / width, (bbox[3] - bbox[1]) / height] });
    }
    const keys = first.getGeoKeys() as { ProjectedCSTypeGeoKey?: number; GeographicTypeGeoKey?: number } | null;
    const code = keys?.ProjectedCSTypeGeoKey ?? keys?.GeographicTypeGeoKey;
    const nodata = first.getGDALNoData();
    // ExtraSamples describes the samples after the colour ones: 1 and 2 are alpha.
    const extra = Array.from((first.fileDirectory.ExtraSamples as ArrayLike<number> | undefined) ?? []);
    const alphaAt = extra.findIndex((v) => v === 1 || v === 2);
    return {
        crs: code && code !== USER_DEFINED ? `EPSG:${code}` : null,
        bbox,
        levels,
        ...(nodata !== null && nodata !== undefined ? { nodata } : {}),
        ...(alphaAt >= 0 ? { alpha: first.getSamplesPerPixel() - extra.length + alphaAt } : {}),
    };
}

/** The coarsest level that is at least as fine as `resolution`; the finest when none is. */
export function levelFor(file: CogFile, resolution: number): CogLevel {
    // Half a zoom level of slack, so that a level a rounding error too coarse is still used.
    const fine = file.levels.filter((l) => l.resolution[0] <= resolution * Math.SQRT2);
    return fine.reduce((a, b) => (b.resolution[0] > a.resolution[0] ? b : a), fine[0] ?? file.levels[0]);
}

/** A pixel window [left, top, right, bottom]. */
export type PixelWindow = [number, number, number, number];

/** The part of a window that lies in the image; null when none does. */
export function insideImage(level: CogLevel, [left, top, right, bottom]: PixelWindow): PixelWindow | null {
    const inside: PixelWindow = [
        Math.max(0, Math.floor(left)), Math.max(0, Math.floor(top)),
        Math.min(level.width, Math.ceil(right)), Math.min(level.height, Math.ceil(bottom)),
    ];
    return inside[0] < inside[2] && inside[1] < inside[3] ? inside : null;
}

/** The scale and offset the file gives for a (0-based) band. */
function scaling(file: CogFile, band: number): [number, number] {
    const meta = file.levels[0].image.getGDALMetadata(band) as Record<string, string> | null;
    return [Number(meta?.SCALE ?? 1), Number(meta?.OFFSET ?? 0)];
}

/** The alpha sample that applies to a band. GDAL's order: a nodata value says which pixels count, an alpha sample only without one. */
const alphaFor = (file: CogFile, band: number): number | undefined =>
    (file.nodata === undefined && file.alpha !== band ? file.alpha : undefined);

/**
 * The values of one pixel: of the render's band, or of every band without a render. In real
 * units, unless the render is about values as stored. Null outside the image and without data.
 */
export async function readPoint(file: CogFile, level: CogLevel, x: number, y: number, render?: RasterRender): Promise<number[] | null> {
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return null;
    const count = file.levels[0].image.getSamplesPerPixel();
    const bands = render ? [(render.band ?? 1) - 1] : Array.from({ length: count }, (_, i) => i).filter((i) => i !== file.alpha);
    const alpha = alphaFor(file, bands[0]);
    const read = await level.image.readRasters({
        window: [x, y, x + 1, y + 1], samples: alpha === undefined ? bands : [...bands, alpha],
    }) as unknown as ArrayLike<number>[];
    const stored = bands.map((_, i) => read[i][0]);
    if (alpha !== undefined && read[bands.length][0] === 0) return null;
    if (stored.every((v) => Number.isNaN(v) || v === file.nodata || v === render?.nodata)) return null;
    return stored.map((v, i) => {
        const [scale, offset] = render?.stored ? [1, 0] : scaling(file, bands[i]);
        // A Float32 1.1 reads as 1.10000002384…, and scaling adds noise of its own.
        return Number.isInteger(v) && scale === 1 && offset === 0 ? v : Number((v * scale + offset).toPrecision(7));
    });
}

/** Writes the colour of pixel `index` of a window to `out` at `at`; a pixel without data is left transparent. */
export type PixelPainter = (index: number, out: Uint8ClampedArray, at: number) => void;

/** Reads the render's band in a window that lies inside the image. */
export async function readPixels(file: CogFile, level: CogLevel, window: PixelWindow, render: RasterRender): Promise<PixelPainter> {
    const full = file.levels[0].image;
    const band = (render.band ?? 1) - 1;
    if (band >= full.getSamplesPerPixel()) throw new Error(`the file has no band ${band + 1}`);
    const [scale, offset] = render.stored ? [1, 0] : scaling(file, band);
    const colorOf = valueColorer(render);
    const alpha = alphaFor(file, band);
    const [values, opacity] = await level.image.readRasters({
        window, samples: alpha === undefined ? [band] : [band, alpha], ...workers(),
    }) as unknown as ArrayLike<number>[];
    return (index, out, at) => {
        const stored = values[index];
        if (stored === file.nodata || stored === render.nodata || opacity?.[index] === 0) return;
        const rgba = colorOf(stored * scale + offset);
        for (let i = 0; i < 4; i++) out[at + i] = rgba[i];
    };
}

/**
 * A window that lies inside the image, as the picture it is: RGBA, transparent where the file has
 * no data. More than 8 bits are scaled down over their whole range.
 */
export async function readImage(file: CogFile, level: CogLevel, window: PixelWindow): Promise<Uint8ClampedArray<ArrayBuffer>> {
    const full = file.levels[0].image;
    const isRgb = full.fileDirectory.PhotometricInterpretation === 2;
    const withAlpha = isRgb && file.alpha !== undefined;
    // With `enableAlpha` every sample of the file comes back, not only the alpha one.
    const samples = withAlpha ? full.getSamplesPerPixel() : 3;
    // For anything but RGB, readRGB converts and drops the rest, so what says "no data" is read beside it.
    const marker = isRgb ? undefined : file.nodata !== undefined && full.getSamplesPerPixel() === 1 ? 0 : file.alpha;
    const [pixels, marks] = await Promise.all([
        level.image.readRGB({ window, enableAlpha: withAlpha, interleave: true, ...workers() }) as unknown as Promise<ArrayLike<number>>,
        marker === undefined ? null : level.image.readRasters({ window, samples: [marker], ...workers() }) as unknown as Promise<ArrayLike<number>[]>,
    ]);
    const bits = full.getBitsPerSample();
    const scale = isRgb && bits > 8 && full.getSampleFormat() === 1 ? 255 / (2 ** bits - 1) : 1;
    const count = (window[2] - window[0]) * (window[3] - window[1]);
    const out = new Uint8ClampedArray(count * 4);
    for (let i = 0; i < count; i++) {
        const at = i * samples;
        const [r, g, b] = [pixels[at], pixels[at + 1], pixels[at + 2]];
        if (isRgb && file.nodata !== undefined && r === file.nodata && g === file.nodata && b === file.nodata) continue;
        if (marks && (marker === file.alpha ? marks[0][i] === 0 : marks[0][i] === file.nodata)) continue;
        out[i * 4] = r * scale;
        out[i * 4 + 1] = g * scale;
        out[i * 4 + 2] = b * scale;
        out[i * 4 + 3] = withAlpha && file.nodata === undefined ? pixels[at + file.alpha!] * scale : 255;
    }
    return out;
}

/** A window, which may reach outside the image, as `size` × `size` RGBA pixels by nearest neighbour; null when it is all outside. */
export async function readColored(
    file: CogFile, level: CogLevel, window: PixelWindow, size: number, render: RasterRender,
): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    const inside = insideImage(level, window);
    if (!inside) return null;
    const paint = await readPixels(file, level, inside, render);
    const [left, top, right, bottom] = window;
    const out = new Uint8ClampedArray(size * size * 4);
    for (let row = 0; row < size; row++) {
        const y = Math.floor(top + ((row + 0.5) * (bottom - top)) / size);
        if (y < inside[1] || y >= inside[3]) continue;
        for (let column = 0; column < size; column++) {
            const x = Math.floor(left + ((column + 0.5) * (right - left)) / size);
            if (x < inside[0] || x >= inside[2]) continue;
            paint((y - inside[1]) * (inside[2] - inside[0]) + (x - inside[0]), out, (row * size + column) * 4);
        }
    }
    return out;
}
