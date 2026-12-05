/**
 * `reproject://` on MapLibre, through `addProtocol`.
 *
 * MapLibre builds a source synchronously, but a reprojected source's `maxzoom`
 * depends on its TileMatrixSet, which has to be fetched first. So the source is
 * handed to MapLibre as a TileJSON url, as `pmtiles://` is: the protocol answers
 * the TileJSON once the grid is known, then the tiles.
 *
 * - `reproject://source/<key>` → TileJSON: `bounds`, and the `maxzoom` at which
 *   the source's finest real level is shown at full detail. Past it MapLibre
 *   upscales, instead of asking for tiles the server never cached.
 * - `reproject://tile/<key>/{z}/{x}/{y}` → an ImageBitmap from the worker, which
 *   MapLibre 5 accepts as is (no PNG round trip).
 *
 * The original `reproject://<template>#tms=…` url never reaches MapLibre: its
 * `{z}/{x}/{y}` address the *source* grid, and MapLibre would fill them in with
 * Web Mercator numbers.
 *
 * Main-thread side only: no OpenLayers here; that lives in the worker.
 */
import { EPSG_DEFS } from '../../utils/epsg-definitions';
import { parseReprojectUrl } from './reproject-url';
import { loadTileMatrixSet, mercatorMaxZoom, truncateTileGrid } from './tile-matrix-set';
import type { ReprojectSourceSpec } from '../../workers/reproject.worker';

type Bounds = [number, number, number, number];

const TILE_SIZE = 256;

interface Registered {
    url: string;
    bounds?: Bounds;
    spec?: Promise<{ spec: ReprojectSourceSpec; maxzoom: number }>;
}

const registered = new Map<string, Registered>();
const keyOf = new Map<string, string>();

/**
 * The url MapLibre is given for a `reproject://` source. Synchronous, so the
 * layer service can build its native source as it does any other; the same
 * source (url and bounds) always gets the same key.
 */
export function reprojectSourceUrl(url: string, bounds?: Bounds): string {
    const identity = JSON.stringify([url, bounds ?? null]);
    let key = keyOf.get(identity);
    if (!key) {
        key = String(registered.size + 1);
        keyOf.set(identity, key);
        registered.set(key, { url, bounds });
    }
    return `reproject://source/${key}`;
}

function specFor(key: string): Promise<{ spec: ReprojectSourceSpec; maxzoom: number }> {
    const entry = registered.get(key);
    if (!entry) return Promise.reject(new Error(`reproject: unknown source ${key}`));
    if (!entry.spec) {
        entry.spec = (async () => {
            const target = parseReprojectUrl(entry.url);
            if (!target) throw new Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${entry.url}`);
            const grid = truncateTileGrid(await loadTileMatrixSet(target.tms), target.maxLevel);
            // Checked here, where the error can name the source, rather than in every worker request.
            if (!EPSG_DEFS[grid.crs.replace(/^EPSG:/i, '')]) throw new Error(`reproject: no proj4 definition for ${grid.crs}`);
            const latitude = entry.bounds ? (entry.bounds[1] + entry.bounds[3]) / 2 : 0;
            return {
                spec: { key: `${key}:${entry.url}`, template: target.template, grid, ...(entry.bounds ? { bounds: entry.bounds } : {}) },
                maxzoom: mercatorMaxZoom(grid, latitude, TILE_SIZE),
            };
        })();
        entry.spec.catch(() => { entry.spec = undefined; });
    }
    return entry.spec;
}

/** A transparent tile, for where the source has nothing: an error would fail the tile and log for every one. */
function emptyTile(): Promise<ImageBitmap> {
    return createImageBitmap(new ImageData(1, 1));
}

export async function reprojectProtocol(
    params: { url: string },
    abortController: AbortController,
): Promise<{ data: unknown }> {
    const source = /^reproject:\/\/source\/([^/]+)$/.exec(params.url);
    if (source) {
        const key = source[1];
        const { maxzoom } = await specFor(key);
        const bounds = registered.get(key)?.bounds;
        return {
            data: {
                tilejson: '3.0.0',
                tiles: [`reproject://tile/${key}/{z}/{x}/{y}`],
                tileSize: TILE_SIZE,
                minzoom: 0,
                maxzoom,
                ...(bounds ? { bounds } : {}),
            },
        };
    }

    const tile = /^reproject:\/\/tile\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
    if (!tile) throw new Error(`reproject: unrecognised url ${params.url}`);
    const [, key, z, x, y] = tile;
    const { spec } = await specFor(key);
    const { requestReprojectedTile } = await import('./reproject-client');
    const bitmap = await requestReprojectedTile(spec, Number(z), Number(x), Number(y), TILE_SIZE, abortController.signal);
    return { data: bitmap ?? await emptyTile() };
}
