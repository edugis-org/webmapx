/** Trial: a Web Mercator tile out of a COG in another CRS, nearest neighbour, through an interpolated grid. */
import proj4 from 'proj4';
import type { RasterRender } from '../../utils/raster-colormap';
import { EPSG_DEFS } from '../../utils/epsg-definitions';
import { insideImage, levelFor, readPixels, type CogFile, type PixelWindow } from './cog-file';

const HALF_WORLD = 20037508.342789244;

type Transform = (point: [number, number]) => [number, number];
const transforms = new Map<string, { toSource: Transform; toLngLat: Transform }>();

export function transformsFor(crs: string) {
    let found = transforms.get(crs);
    if (!found) {
        const code = crs.replace(/^EPSG:/, '');
        // UTM is a formula, not a list: WGS84 north and south, and ETRS89.
        const utm = /^(326|327|258)(\d\d)$/.exec(code);
        const def = EPSG_DEFS[code] ?? (utm ? `+proj=utm +zone=${Number(utm[2])}${utm[1] === '327' ? ' +south' : ''} +ellps=${utm[1] === '258' ? 'GRS80' : 'WGS84'} +towgs84=0,0,0 +units=m +no_defs` : undefined);
        if (!def) throw new Error(`cog: no definition for ${crs}`);
        const forward = proj4('EPSG:3857', def);
        const geographic = proj4('EPSG:4326', def);
        found = { toSource: (p) => forward.forward(p) as [number, number], toLngLat: (p) => geographic.inverse(p) as [number, number] };
        transforms.set(crs, found);
    }
    return found;
}

/** `cells`: how many grid cells a tile side is divided in; `size` projects every pixel exactly. */
export async function reprojectTile(file: CogFile, render: RasterRender, z: number, x: number, y: number, size = 256, cells = 16): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
    const { toSource } = transformsFor(file.crs!);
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
    const paint = await readPixels(file, level, inside, render);
    const out = new Uint8ClampedArray(size * size * 4);
    const width = inside[2] - inside[0];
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
            const px = Math.floor((mix(gx) - left) / rx);
            const py = Math.floor((top - mix(gy)) / ry);
            if (px < inside[0] || px >= inside[2] || py < inside[1] || py >= inside[3]) continue;
            paint((py - inside[1]) * width + (px - inside[0]), out, (row * size + column) * 4);
        }
    }
    return out;
}
