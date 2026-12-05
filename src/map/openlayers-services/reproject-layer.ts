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
import TileGrid from 'ol/tilegrid/TileGrid';
import { get as getProjection, transformExtent } from 'ol/proj';
import { register } from 'ol/proj/proj4';
import proj4 from 'proj4';
import type { Extent } from 'ol/extent';
import { EPSG_DEFS } from '../../utils/epsg-definitions';
import { parseReprojectUrl } from '../reproject/reproject-url';
import { loadTileMatrixSet, truncateTileGrid, type SourceTileGrid } from '../reproject/tile-matrix-set';

export interface ReprojectLayerOptions {
    attribution?: string;
    /** The data extent in lon/lat: no tile outside it is ever requested. */
    bounds?: [number, number, number, number];
    minZoom?: number;
    maxZoom?: number;
    opacity?: number;
}

/** Teaches OL (through proj4) the source's CRS; throws for one webmapx has no definition of. */
export function ensureSourceProjection(crs: string): void {
    if (getProjection(crs)) return;
    const code = crs.replace(/^EPSG:/i, '');
    const def = EPSG_DEFS[code];
    if (!def) throw new Error(`reproject: no proj4 definition for ${crs}`);
    proj4.defs(crs, def);
    register(proj4);
}

/**
 * The OL tile grid for a source grid. The extent is the data's bounds in the
 * source CRS, which is what stops OL from asking for tiles elsewhere — and,
 * unlike a layer extent in view coordinates, stays right when the view's
 * projection is switched.
 */
export function olTileGridFor(grid: SourceTileGrid, bounds?: [number, number, number, number]): TileGrid {
    const extent: Extent | undefined = bounds ? transformExtent(bounds, 'EPSG:4326', grid.crs) : undefined;
    const sameOrigin = grid.origins.every((o) => o[0] === grid.origins[0][0] && o[1] === grid.origins[0][1]);
    const sameSize = grid.tileSizes.every((s) => s[0] === grid.tileSizes[0][0] && s[1] === grid.tileSizes[0][1]);
    return new TileGrid({
        ...(sameOrigin ? { origin: grid.origins[0] } : { origins: grid.origins }),
        resolutions: grid.resolutions,
        ...(sameSize ? { tileSize: grid.tileSizes[0] } : { tileSizes: grid.tileSizes }),
        ...(extent ? { extent } : {}),
    });
}

/** Fills a source template for one tile; `{z}` is the level's tile matrix id, not its index. */
export function sourceTileUrl(template: string, grid: SourceTileGrid, z: number, x: number, y: number): string {
    return template
        .replace(/\{z\}/g, grid.matrixIds[z])
        .replace(/\{x\}/g, String(x))
        .replace(/\{y\}/g, String(y));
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
