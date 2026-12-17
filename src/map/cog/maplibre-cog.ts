/**
 * The COGs maplibre-cog-protocol cannot draw, as tiles for MapLibre: values coloured by a table
 * (`#colormap:`), map sheets (`#mosaic:`) and files in another projection than Web Mercator.
 *
 * MapLibre repeats a source's url in every tile request, and a colour table of 256 classes makes
 * that url thousands of characters long. So the source gets a short stand-in, as `reproject://`
 * does: `cog://tiles/<key>` answers the TileJSON, `cog://tiles/<key>/{z}/{x}/{y}` the tiles.
 */
import type { RasterRender } from '../../utils/raster-colormap';
import { archiveFileUrl, archiveProtocolOf, cogColormap, cogMosaicAsset } from '../archive-urls';
import { isWebMercator } from './cog-crs';

const PREFIX = 'cog://tiles/';
const TILE_SIZE = 256;

const registered = new Map<string, { file: string; render?: RasterRender; mosaic?: string }>();
const keyOf = new Map<string, string>();

/**
 * The url MapLibre is given for a COG source; one the library draws itself comes back as it is.
 * `crs` is what the source says about the file.
 */
export function cogSourceUrl(url: string, crs?: string): string {
    if (archiveProtocolOf(url) !== 'cog') return url;
    const render = cogColormap(url) ?? undefined;
    const mosaic = cogMosaicAsset(url) ?? undefined;
    const elsewhere = crs !== undefined && !isWebMercator(crs) && !url.includes('#');
    if (!render && !mosaic && !elsewhere) return url;
    let key = keyOf.get(url);
    if (!key) {
        key = String(registered.size + 1);
        keyOf.set(url, key);
        registered.set(key, { file: archiveFileUrl(url), render, mosaic });
    }
    return `${PREFIX}${key}`;
}

export const isCogTileRequest = (url: string): boolean => url.startsWith(PREFIX);

export async function cogTileProtocol(params: { url: string }): Promise<{ data: unknown }> {
    const [key, z, x, y] = params.url.slice(PREFIX.length).split('/');
    const entry = registered.get(key);
    if (!entry) throw new Error(`cog: unknown source ${key}`);
    const tile = [Number(z), Number(x), Number(y)] as const;
    let rgba: Uint8ClampedArray<ArrayBuffer> | null;
    let extent: { bounds: number[]; minzoom: number; maxzoom: number };

    if (entry.mosaic) {
        const { mosaicTile, mosaicZooms, openMosaic } = await import('./mosaic');
        const mosaic = await openMosaic(entry.file, entry.mosaic);
        if (z === undefined) extent = { bounds: mosaic.bounds, ...(await mosaicZooms(mosaic)) };
        else rgba = await mosaicTile(mosaic, ...tile);
    } else {
        const { openCog } = await import('./cog-file');
        const { mercatorExtent, warpTile } = await import('./reproject-tile');
        const file = await openCog(entry.file);
        if (z === undefined) extent = { ...mercatorExtent(file), minzoom: 0 };
        else rgba = await warpTile(file, entry.render, ...tile);
    }

    if (z === undefined) {
        return { data: { tilejson: '3.0.0', tiles: [`${PREFIX}${key}/{z}/{x}/{y}`], tileSize: TILE_SIZE, ...extent! } };
    }
    return { data: await createImageBitmap(rgba! ? new ImageData(rgba!, TILE_SIZE, TILE_SIZE) : new ImageData(1, 1)) };
}
