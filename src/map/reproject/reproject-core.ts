/**
 * One Web Mercator tile out of a source grid in another CRS — the work OL's
 * `ReprojTile` does, for engines that have no reprojection of their own
 * (MapLibre, and later Leaflet and Cesium).
 *
 * The geometry is OL's, not a second implementation: `Triangulation` and
 * `render` from `ol/reproj`, so every engine shows the same pixels the
 * OpenLayers layer does. Split in two so the half that decides *what* to fetch
 * runs, and is tested, in plain Node: `planTile` is arithmetic only, and
 * `renderTile` needs a canvas (OffscreenCanvas in the worker).
 *
 * Unlike `ReprojTile`, no wrap-around across the antimeridian: no source this is
 * for wraps (a national grid), and a wrapping source would need it re-added.
 */
import Triangulation from 'ol/reproj/Triangulation';
import { calculateSourceExtentResolution, canvasPool, render } from 'ol/reproj';
import { ERROR_THRESHOLD } from 'ol/reproj/common';
import { get as getProjection } from 'ol/proj';
import { getArea, getIntersection, type Extent } from 'ol/extent';
import type TileGrid from 'ol/tilegrid/TileGrid';

/** Half the Web Mercator world, in metres. */
const HALF_WORLD = 20037508.342789244;

/** The extent of Web Mercator tile z/x/y, in EPSG:3857 metres. */
export function mercatorTileExtent(z: number, x: number, y: number): Extent {
    const span = (2 * HALF_WORLD) / 2 ** z;
    const minX = -HALF_WORLD + x * span;
    const maxY = HALF_WORLD - y * span;
    return [minX, maxY - span, minX + span, maxY];
}

export interface SourceTileRef {
    z: number;
    x: number;
    y: number;
    /** The tile's extent in the source CRS. */
    extent: Extent;
}

export interface TilePlan {
    targetExtent: Extent;
    targetResolution: number;
    sourceResolution: number;
    /** The source level `sourceTiles` are at: the one nearest the target's resolution. */
    sourceZ: number;
    sourceTiles: SourceTileRef[];
    triangulation: Triangulation;
}

/**
 * What a Mercator tile needs from the source, or null when it needs nothing:
 * the tile lies outside the source grid's extent (its `bounds`), which is what
 * keeps a map elsewhere from sending a single request.
 */
export function planTile(sourceGrid: TileGrid, sourceCrs: string, z: number, x: number, y: number, tileSize = 256): TilePlan | null {
    const sourceProj = getProjection(sourceCrs);
    const targetProj = getProjection('EPSG:3857');
    if (!sourceProj || !targetProj) throw new Error(`reproject: projection ${sourceCrs} is not registered`);

    const targetExtent = mercatorTileExtent(z, x, y);
    const targetResolution = (targetExtent[2] - targetExtent[0]) / tileSize;
    const maxSourceExtent = sourceGrid.getExtent();

    const sourceResolution = calculateSourceExtentResolution(sourceProj, targetProj, targetExtent, targetResolution);
    if (!Number.isFinite(sourceResolution) || sourceResolution <= 0) return null;

    const triangulation = new Triangulation(
        sourceProj, targetProj, targetExtent, maxSourceExtent,
        sourceResolution * ERROR_THRESHOLD, targetResolution,
    );
    if (triangulation.getTriangles().length === 0) return null;

    let sourceExtent = triangulation.calculateSourceExtent();
    if (maxSourceExtent) sourceExtent = getIntersection(sourceExtent, maxSourceExtent);
    if (!getArea(sourceExtent)) return null;

    // Past the grid's last level this keeps answering that level: the upscale.
    const sourceZ = sourceGrid.getZForResolution(sourceResolution);
    const range = sourceGrid.getTileRangeForExtentAndZ(sourceExtent, sourceZ);
    const sourceTiles: SourceTileRef[] = [];
    for (let sx = range.minX; sx <= range.maxX; sx++) {
        for (let sy = range.minY; sy <= range.maxY; sy++) {
            sourceTiles.push({ z: sourceZ, x: sx, y: sy, extent: sourceGrid.getTileCoordExtent([sourceZ, sx, sy]) });
        }
    }
    if (sourceTiles.length === 0) return null;

    return { targetExtent, targetResolution, sourceResolution, sourceZ, sourceTiles, triangulation };
}

export interface LoadedSourceTile {
    extent: Extent;
    image: ImageBitmap;
}

/**
 * Warps the loaded source tiles into the target tile. Tiles that failed to
 * load (a 404 at the coverage edge) are simply absent, leaving that part
 * transparent, as OL does. Null when nothing loaded at all.
 */
export function renderTile(plan: TilePlan, sourceGrid: TileGrid, loaded: LoadedSourceTile[], tileSize = 256): ImageBitmap | null {
    if (loaded.length === 0) return null;
    const canvas = render(
        tileSize, tileSize, 1,
        // The resolution of the level the tiles were fetched at, as ReprojTile passes it —
        // not the ideal one, which differs whenever the source is upscaled past its last level.
        sourceGrid.getResolution(plan.sourceZ), sourceGrid.getExtent(),
        plan.targetResolution, plan.targetExtent,
        plan.triangulation,
        loaded.map(({ extent, image }) => ({ extent, image })),
        0, false, true,
    ) as OffscreenCanvas;
    const bitmap = canvas.transferToImageBitmap();
    // `render` takes its canvas from OL's pool; hand it back, as ReprojTile.release() does.
    canvasPool.push(canvas);
    return bitmap;
}
