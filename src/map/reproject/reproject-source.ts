/**
 * A `reproject://` source made ready for an engine that warps in the worker
 * (MapLibre, Leaflet, Cesium): its tile matrix set read and cut at `maxlevel`,
 * its CRS checked, and the Web Mercator `maxzoom` past which the engine should
 * upscale rather than request. Read once per source and shared by every map.
 *
 * Main-thread side: no OpenLayers here; that lives in the worker.
 */
import { EPSG_DEFS } from '../../utils/epsg-definitions';
import { parseReprojectUrl } from './reproject-url';
import { loadTileMatrixSet, mercatorMaxZoom, truncateTileGrid } from './tile-matrix-set';
import type { ReprojectSourceSpec } from '../../workers/reproject.worker';

export type Bounds = [number, number, number, number];

/** The Mercator tiles the worker renders. */
export const REPROJECT_TILE_SIZE = 256;

export interface ReprojectSource {
    /** What the worker needs per tile request. */
    spec: ReprojectSourceSpec;
    /** The Mercator zoom showing the finest real level at full detail. */
    maxzoom: number;
    bounds?: Bounds;
}

const sources = new Map<string, Promise<ReprojectSource>>();

export function loadReprojectSource(url: string, bounds?: Bounds): Promise<ReprojectSource> {
    const identity = JSON.stringify([url, bounds ?? null]);
    let promise = sources.get(identity);
    if (!promise) {
        promise = (async () => {
            const target = parseReprojectUrl(url);
            if (!target) throw new Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${url}`);
            const grid = truncateTileGrid(await loadTileMatrixSet(target.tms), target.maxLevel);
            // Checked here, where the error can name the source, rather than in every worker request.
            if (!EPSG_DEFS[grid.crs.replace(/^EPSG:/i, '')]) throw new Error(`reproject: no proj4 definition for ${grid.crs}`);
            const latitude = bounds ? (bounds[1] + bounds[3]) / 2 : 0;
            return {
                spec: { key: identity, template: target.template, grid, ...(bounds ? { bounds } : {}) },
                maxzoom: mercatorMaxZoom(grid, latitude, REPROJECT_TILE_SIZE),
                ...(bounds ? { bounds } : {}),
            };
        })();
        sources.set(identity, promise);
        // A failed read is not remembered: a slow server at one moment must not disable the layer for the session.
        promise.catch(() => sources.delete(identity));
    }
    return promise;
}
