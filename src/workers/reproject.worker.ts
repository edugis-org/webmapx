/**
 * Reprojects raster tiles off the main thread: fetches the source tiles a
 * Web Mercator tile needs, warps them with `ol/reproj`, and hands back an
 * ImageBitmap (transferred, not copied).
 *
 * Decoded source tiles are kept in a small LRU, because neighbouring target
 * tiles share most of their source tiles — a source tile typically feeds two
 * to four target tiles. The client routes neighbours to the same worker so
 * that sharing actually happens.
 *
 * A 404 is an empty tile, not an error: ArcGIS caches answer 404 wherever
 * they have no imagery inside their extent, and the edge of the coverage must
 * stay transparent rather than fail the whole target tile.
 */
/// <reference lib="webworker" />
import type TileGrid from 'ol/tilegrid/TileGrid';
import { ensureSourceProjection, olTileGridFor, sourceTileUrl } from '../map/reproject/ol-grid';
import { planTile, renderTile, type LoadedSourceTile } from '../map/reproject/reproject-core';
import type { SourceTileGrid } from '../map/reproject/tile-matrix-set';

export interface ReprojectSourceSpec {
    /** Identifies the spec, so the worker builds its OL grid once. */
    key: string;
    template: string;
    grid: SourceTileGrid;
    bounds?: [number, number, number, number];
}

export type ReprojectWorkerRequest =
    | { type: 'tile'; id: number; spec: ReprojectSourceSpec; z: number; x: number; y: number; tileSize: number }
    | { type: 'cancel'; id: number };

export type ReprojectWorkerResponse =
    | { id: number; bitmap: ImageBitmap | null; error?: undefined }
    | { id: number; bitmap?: undefined; error: string };

const MAX_CACHED_SOURCE_TILES = 256;

const grids = new Map<string, TileGrid>();
/** url → decoded tile (null: the server has none there). Insertion order is recency. */
const sourceCache = new Map<string, Promise<ImageBitmap | null>>();
const cancelled = new Set<number>();

function gridFor(spec: ReprojectSourceSpec): TileGrid {
    let grid = grids.get(spec.key);
    if (!grid) {
        ensureSourceProjection(spec.grid.crs);
        grid = olTileGridFor(spec.grid, spec.bounds);
        grids.set(spec.key, grid);
    }
    return grid;
}

function loadSourceTile(url: string): Promise<ImageBitmap | null> {
    const cached = sourceCache.get(url);
    if (cached) {
        sourceCache.delete(url);
        sourceCache.set(url, cached);
        return cached;
    }
    const promise = (async () => {
        const response = await fetch(url, { mode: 'cors' });
        if (!response.ok) {
            if (response.status === 404) return null;
            throw new Error(`HTTP ${response.status} for ${url}`);
        }
        return createImageBitmap(await response.blob());
    })();
    sourceCache.set(url, promise);
    // A failure other than "no tile here" may be transient: do not remember it.
    promise.catch(() => sourceCache.delete(url));
    // Evicted bitmaps are left to the garbage collector rather than closed: a render
    // that started before the eviction may still be about to draw one.
    while (sourceCache.size > MAX_CACHED_SOURCE_TILES) {
        sourceCache.delete(sourceCache.keys().next().value as string);
    }
    return promise;
}

async function reprojectTile(request: Extract<ReprojectWorkerRequest, { type: 'tile' }>): Promise<ImageBitmap | null> {
    const { spec, z, x, y, tileSize, id } = request;
    const grid = gridFor(spec);
    const plan = planTile(grid, spec.grid.crs, z, x, y, tileSize);
    if (!plan) return null;

    const results = await Promise.all(plan.sourceTiles.map(async (tile) => {
        const image = await loadSourceTile(sourceTileUrl(spec.template, spec.grid, tile.z, tile.x, tile.y));
        return image ? { extent: tile.extent, image } : null;
    }));
    // Cancelled while loading: the tiles are cached for whoever asks next, but nobody wants this render.
    if (cancelled.delete(id)) return null;
    return renderTile(plan, grid, results.filter((r): r is LoadedSourceTile => r !== null), tileSize);
}

self.onmessage = async (event: MessageEvent<ReprojectWorkerRequest>) => {
    const request = event.data;
    if (request.type === 'cancel') {
        cancelled.add(request.id);
        return;
    }
    try {
        const bitmap = await reprojectTile(request);
        const response: ReprojectWorkerResponse = { id: request.id, bitmap };
        (self as DedicatedWorkerGlobalScope).postMessage(response, bitmap ? [bitmap] : []);
    } catch (error) {
        cancelled.delete(request.id);
        const response: ReprojectWorkerResponse = { id: request.id, error: error instanceof Error ? error.message : String(error) };
        (self as DedicatedWorkerGlobalScope).postMessage(response);
    }
};
