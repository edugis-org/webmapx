/**
 * A source grid in OpenLayers terms: its projection registered through proj4
 * and its levels as an OL `TileGrid`. Shared by the OpenLayers layer (where OL
 * reprojects) and the reprojection worker (where `ol/reproj` runs for the
 * engines that cannot reproject), so both address the source tiles identically.
 *
 * No DOM: this runs inside a worker.
 */
import TileGrid from 'ol/tilegrid/TileGrid';
import { get as getProjection, transformExtent } from 'ol/proj';
import { register } from 'ol/proj/proj4';
import proj4 from 'proj4';
import type { Extent } from 'ol/extent';
import { EPSG_DEFS } from '../../utils/epsg-definitions';
import type { SourceTileGrid } from './tile-matrix-set';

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
