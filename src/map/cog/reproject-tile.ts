/**
 * A Web Mercator tile out of a COG in another CRS, for an engine that cannot reproject: values by
 * nearest neighbour, images blended between pixels, with the projection worked out on a grid and interpolated between, since projecting
 * every pixel costs more than reading them. Compared with gdalwarp in `scripts/bench-cog-reproject.ts`.
 */
import proj4 from 'proj4';
import type { RasterRender } from '../../utils/raster-colormap';
import { epsgDefinition } from '../../utils/epsg-definitions';
import { isWebMercator } from './cog-crs';
import { insideImage, levelFor, readColored, readImage, readPixels, type CogFile, type PixelWindow } from './cog-file';

const HALF_WORLD = 20037508.342789244;

type Transform = (point: [number, number]) => [number, number];
const transforms = new Map<string, { toSource: Transform; toLngLat: Transform; fromLngLat: Transform }>();

export function transformsFor(crs: string) {
    let found = transforms.get(crs);
    if (!found) {
        const def = isWebMercator(crs) ? 'EPSG:3857' : epsgDefinition(crs);
        if (!def) throw new Error(`cog: no definition for ${crs}`);
        const forward = proj4('EPSG:3857', def);
        const geographic = proj4('EPSG:4326', def);
        found = { toSource: (p) => forward.forward(p) as [number, number], toLngLat: (p) => geographic.inverse(p) as [number, number], fromLngLat: (p) => geographic.forward(p) as [number, number] };
        transforms.set(crs, found);
    }
    return found;
}

/**
 * The tile z/x/y: values coloured by `render`, or without one the image as it is.
 *
 * `cells`: grid cells along a tile side; `size` projects nearly every pixel. Low zooms get more:
 * a tile of a continent bends more than 16 cells can follow.
 */
export async function reprojectTile(file: CogFile, render: RasterRender | undefined, z: number, x: number, y: number, size = 256, cells = z < 4 ? 64 : 16): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    const { toSource } = transformsFor(file.crs ?? 'EPSG:3857');
    const span = (2 * HALF_WORLD) / 2 ** z;
    const west = -HALF_WORLD + x * span;
    const north = HALF_WORLD - y * span;
    const n = cells + 1;
    const gx = new Float64Array(n * n);
    const gy = new Float64Array(n * n);
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const [sx, sy] = toSource([west + (i / cells) * span, north - (j / cells) * span]);
            gx[j * n + i] = sx;
            gy[j * n + i] = sy;
            if (sx < minX) minX = sx;
            if (sx > maxX) maxX = sx;
            if (sy < minY) minY = sy;
            if (sy > maxY) maxY = sy;
        }
    }
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) return null;
    // Source units per tile pixel, across the diagonal: the same for a rotated grid.
    const resolution = Math.hypot(gx[n * n - 1] - gx[0], gy[n * n - 1] - gy[0]) / (size * Math.SQRT2);
    const level = levelFor(file, resolution);
    const [rx, ry] = level.resolution;
    const [left, , , top] = file.bbox;
    const window: PixelWindow = [(minX - left) / rx - 1, (top - maxY) / ry - 1, (maxX - left) / rx + 1, (top - minY) / ry + 1];
    const inside = insideImage(level, window);
    if (!inside) return null;
    const paint = render ? await readPixels(file, level, inside, render) : null;
    const image = render ? null : await readImage(file, level, inside);
    const out = new Uint8ClampedArray(size * size * 4);
    const width = inside[2] - inside[0];
    const height = inside[3] - inside[1];
    const step = size / cells;
    for (let row = 0; row < size; row++) {
        const v = (row + 0.5) / step;
        const j = Math.min(cells - 1, Math.floor(v));
        const fv = v - j;
        for (let column = 0; column < size; column++) {
            const u = (column + 0.5) / step;
            const i = Math.min(cells - 1, Math.floor(u));
            const fu = u - i;
            const a = j * n + i;
            const mix = (g: Float64Array) => (g[a] * (1 - fu) + g[a + 1] * fu) * (1 - fv) + (g[a + n] * (1 - fu) + g[a + n + 1] * fu) * fv;
            const u0 = (mix(gx) - left) / rx - inside[0];
            const v0 = (top - mix(gy)) / ry - inside[1];
            const px = Math.floor(u0);
            const py = Math.floor(v0);
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            if (paint) paint(py * width + px, out, (row * size + column) * 4);
            else blend(image!, width, height, u0, v0, out, (row * size + column) * 4);
        }
    }
    return out;
}

/** The pixel at a place between four pixels of an image; next to a transparent one the nearest, so that an edge stays sharp. */
function blend(image: Uint8ClampedArray, width: number, height: number, u: number, v: number, out: Uint8ClampedArray, at: number): void {
    const x = Math.max(0, Math.min(width - 1, u - 0.5));
    const y = Math.max(0, Math.min(height - 1, v - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const right = x0 + 1 < width ? 4 : 0;
    const below = y0 + 1 < height ? width * 4 : 0;
    const a = (y0 * width + x0) * 4;
    const fx = x - x0;
    const fy = y - y0;
    if (image[a + 3] !== 255 || image[a + right + 3] !== 255 || image[a + below + 3] !== 255 || image[a + right + below + 3] !== 255) {
        const nearest = (Math.floor(v) * width + Math.floor(u)) * 4;
        for (let i = 0; i < 4; i++) out[at + i] = image[nearest + i];
        return;
    }
    for (let i = 0; i < 3; i++) {
        out[at + i] = (image[a + i] * (1 - fx) + image[a + right + i] * fx) * (1 - fy)
            + (image[a + below + i] * (1 - fx) + image[a + right + below + i] * fx) * fy;
    }
    out[at + 3] = 255;
}

/** A 256-px tile of a file in any known CRS. Coloured values already in Web Mercator need no grid. */
export async function warpTile(file: CogFile, render: RasterRender | undefined, z: number, x: number, y: number): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    if (!render || (file.crs && !isWebMercator(file.crs))) return reprojectTile(file, render, z, x, y);
    const [west, , , north] = file.bbox;
    const span = (2 * HALF_WORLD) / 2 ** z;
    const left = -HALF_WORLD + x * span;
    const top = HALF_WORLD - y * span;
    const level = levelFor(file, span / 256);
    const [rx, ry] = level.resolution;
    return readColored(file, level, [(left - west) / rx, (north - top) / ry, (left + span - west) / rx, (north - top + span) / ry], 256, render);
}

/** Where a file lies (WGS84) and the 256-px tile zoom that shows its finest pixels. */
export function mercatorExtent(file: CogFile): { bounds: [number, number, number, number]; maxzoom: number } {
    const [west, south, east, north] = file.bbox;
    const { toLngLat } = transformsFor(file.crs ?? 'EPSG:3857');
    const edge = [0, 0.25, 0.5, 0.75, 1].flatMap((f) => {
        const px = west + f * (east - west);
        const py = south + f * (north - south);
        return [toLngLat([px, south]), toLngLat([px, north]), toLngLat([west, py]), toLngLat([east, py])];
    });
    const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
    const lng = edge.map((p) => clamp(p[0], 180));
    const lat = edge.map((p) => clamp(p[1], 85.0511));
    // Degrees of longitude per pixel along the middle: a Mercator zoom is a division of 360 of them.
    const middle = (south + north) / 2;
    const perPixel = Math.abs(toLngLat([(west + east) / 2 + file.levels[0].resolution[0], middle])[0] - toLngLat([(west + east) / 2, middle])[0]);
    return {
        bounds: [Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)],
        maxzoom: Math.max(0, Math.min(22, Math.round(Math.log2(360 / (256 * perPixel))))),
    };
}
