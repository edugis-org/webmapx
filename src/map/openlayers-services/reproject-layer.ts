/**
 * `reproject://` raster sources on OpenLayers.
 *
 * OpenLayers reprojects raster tiles itself (`ol/reproj`), so nothing is warped
 * here: the source is given its own projection and the grid its TileMatrixSet
 * describes, and OL does the rest — measured on topotijdreis at 1–8 ms per tile
 * against 45–200 ms to download it. The other engines will warp in a worker.
 *
 * Imported dynamically by the layer service, so proj4 registration and the
 * TileMatrixSet reader load only for a map that draws one of these.
 */
import TileLayer from 'ol/layer/Tile';
import XYZ from 'ol/source/XYZ';
import { parseReprojectUrl } from '../reproject/reproject-url';
import { loadTileMatrixSet, truncateTileGrid } from '../reproject/tile-matrix-set';
import { ensureSourceProjection, olTileGridFor, sourceTileUrl } from '../reproject/ol-grid';

export interface ReprojectLayerOptions {
    attribution?: string;
    /** The data extent in lon/lat: no tile outside it is ever requested. */
    bounds?: [number, number, number, number];
    minZoom?: number;
    maxZoom?: number;
    opacity?: number;
}

export async function createReprojectLayer(url: string, options: ReprojectLayerOptions): Promise<TileLayer<XYZ>> {
    const target = parseReprojectUrl(url);
    if (!target) throw new Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${url}`);
    const grid = truncateTileGrid(await loadTileMatrixSet(target.tms), target.maxLevel);
    ensureSourceProjection(grid.crs);

    const source = new XYZ({
        projection: grid.crs,
        tileGrid: olTileGridFor(grid, options.bounds),
        tileUrlFunction: ([z, x, y]) => sourceTileUrl(target.template, grid, z, x, y),
        // The tiles are drawn into a canvas to be warped; without CORS that canvas is tainted.
        crossOrigin: 'anonymous',
        attributions: options.attribution,
    });

    return new TileLayer({
        source,
        minZoom: options.minZoom,
        maxZoom: options.maxZoom,
        opacity: options.opacity ?? 1,
    });
}
