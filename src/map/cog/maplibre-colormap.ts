/**
 * `cog://…#colormap:` on MapLibre.
 *
 * MapLibre repeats a source's url in every tile request, and a colour table of 256 classes makes
 * that url thousands of characters long. So the source gets a short stand-in, as `reproject://`
 * does: `cog://colormap/<key>` answers the TileJSON, `cog://colormap/<key>/{z}/{x}/{y}` the tiles.
 *
 * The file has to be in Web Mercator: MapLibre has no reprojection of its own.
 */
import type { RasterRender } from '../../utils/raster-colormap';
import { archiveFileUrl, cogColormap } from '../archive-urls';
import { isWebMercator } from './web-mercator';

const PREFIX = 'cog://colormap/';
const TILE_SIZE = 256;
const HALF_WORLD = 20037508.342789244;

const registered = new Map<string, { file: string; render: RasterRender }>();
const keyOf = new Map<string, string>();

/** The url MapLibre is given for a `#colormap:` source; any other url comes back as it is. */
export function cogSourceUrl(url: string): string {
    const render = cogColormap(url);
    if (!render) return url;
    let key = keyOf.get(url);
    if (!key) {
        key = String(registered.size + 1);
        keyOf.set(url, key);
        registered.set(key, { file: archiveFileUrl(url), render });
    }
    return `${PREFIX}${key}`;
}

export const isCogColormapRequest = (url: string): boolean => url.startsWith(PREFIX);

const toLngLat = (x: number, y: number): [number, number] => [
    (x / HALF_WORLD) * 180,
    (Math.atan(Math.sinh((y / HALF_WORLD) * Math.PI)) * 180) / Math.PI,
];

export async function cogColormapProtocol(params: { url: string }): Promise<{ data: unknown }> {
    const [key, z, x, y] = params.url.slice(PREFIX.length).split('/');
    const entry = registered.get(key);
    if (!entry) throw new Error(`cog: unknown source ${key}`);
    const { openCog, levelFor, readColored } = await import('./cog-file');
    const file = await openCog(entry.file);
    if (file.crs && !isWebMercator(file.crs)) throw new Error(`cog: ${entry.file} is in ${file.crs}, not in Web Mercator`);
    const [west, south, east, north] = file.bbox;

    if (z === undefined) {
        const finest = file.levels[0].resolution[0];
        return {
            data: {
                tilejson: '3.0.0',
                tiles: [`${PREFIX}${key}/{z}/{x}/{y}`],
                tileSize: TILE_SIZE,
                minzoom: 0,
                maxzoom: Math.max(0, Math.round(Math.log2((2 * HALF_WORLD) / (TILE_SIZE * finest)))),
                bounds: [...toLngLat(west, south), ...toLngLat(east, north)],
            },
        };
    }

    const span = (2 * HALF_WORLD) / 2 ** Number(z);
    const left = -HALF_WORLD + Number(x) * span;
    const top = HALF_WORLD - Number(y) * span;
    const level = levelFor(file, span / TILE_SIZE);
    const [rx, ry] = level.resolution;
    const rgba = await readColored(
        file, level,
        [(left - west) / rx, (north - top) / ry, (left + span - west) / rx, (north - top + span) / ry],
        TILE_SIZE, entry.render,
    );
    return { data: await createImageBitmap(rgba ? new ImageData(rgba, TILE_SIZE, TILE_SIZE) : new ImageData(1, 1)) };
}
