/**
 * What a COG holds at one place, for the info tool. Read from the file itself, so it needs nothing
 * of the engine that draws it.
 *
 * Imported dynamically, as `cog-file.ts` is.
 */
import { colormapClass, type RasterRender } from '../../utils/raster-colormap';
import { wrapLongitude } from '../../utils/point-feature-info';
import { isWebMercator } from './cog-crs';
import { levelFor, openCog, readPoint } from './cog-file';
import { openMosaic, sheetsAt } from './mosaic';
import { transformsFor } from './reproject-tile';

const HALF_WORLD = 20037508.342789244;

/** The same for map sheets: the sheet's name and its values. Null where the sheets are not drawn. */
export async function mosaicValueAt(listUrl: string, asset: string, at: [number, number], zoom: number): Promise<Record<string, unknown> | null> {
    const mosaic = await openMosaic(listUrl, asset);
    if (zoom < mosaic.switchZoom) return null;
    for (const sheet of sheetsAt(mosaic, wrapLongitude(at[0]), at[1])) {
        const values = await cogValueAt(sheet.url, at, zoom);
        if (values) return { ...(sheet.title ? { sheet: sheet.title } : {}), ...values };
    }
    return null;
}

/**
 * The value of the raster at a place, as properties: `class` (its legend text) and `value`, or
 * `band 1`, `band 2`, … for a file drawn as an image. Null where the file has no data.
 *
 * Read from the overview the map draws at this zoom (256-px tiles, the nearest level), so the
 * answer is about the pixel that was clicked: a coloured spot far zoomed out can be empty in the
 * full image.
 */
export async function cogValueAt(url: string, [lng, lat]: [number, number], zoom: number, render?: RasterRender): Promise<Record<string, unknown> | null> {
    const file = await openCog(url);
    const { toSource, fromLngLat } = transformsFor(file.crs && !isWebMercator(file.crs) ? file.crs : 'EPSG:3857');
    const at = fromLngLat([wrapLongitude(lng), lat]);
    if (!at.every(Number.isFinite)) return null;
    const perPixel = (2 * HALF_WORLD) / (256 * 2 ** Math.round(zoom + 1));
    const [mx, my] = transformsFor('EPSG:3857').fromLngLat([wrapLongitude(lng), lat]);
    const [a, b] = [toSource([mx, my]), toSource([mx + perPixel, my - perPixel])];
    const level = levelFor(file, Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.SQRT2);
    const [left, , , top] = file.bbox;
    const values = await readPoint(
        file, level, Math.floor((at[0] - left) / level.resolution[0]), Math.floor((top - at[1]) / level.resolution[1]), render,
    );
    if (!values) return null;
    if (!render) return values.length === 1 ? { value: values[0] } : Object.fromEntries(values.map((v, i) => [`band ${i + 1}`, v]));
    const name = colormapClass(render, values[0]);
    return { ...(name ? { class: name } : {}), value: values[0] };
}
