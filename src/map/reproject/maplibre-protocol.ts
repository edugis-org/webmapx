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
import { loadReprojectSource, REPROJECT_TILE_SIZE, type Bounds } from './reproject-source';

const registered = new Map<string, { url: string; bounds?: Bounds }>();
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

function sourceFor(key: string) {
    const entry = registered.get(key);
    if (!entry) return Promise.reject(new Error(`reproject: unknown source ${key}`));
    return loadReprojectSource(entry.url, entry.bounds);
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
        const { maxzoom, bounds } = await sourceFor(key);
        return {
            data: {
                tilejson: '3.0.0',
                tiles: [`reproject://tile/${key}/{z}/{x}/{y}`],
                tileSize: REPROJECT_TILE_SIZE,
                minzoom: 0,
                maxzoom,
                ...(bounds ? { bounds } : {}),
            },
        };
    }

    const tile = /^reproject:\/\/tile\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url);
    if (!tile) throw new Error(`reproject: unrecognised url ${params.url}`);
    const [, key, z, x, y] = tile;
    const { spec } = await sourceFor(key);
    const { requestReprojectedTile } = await import('./reproject-client');
    const bitmap = await requestReprojectedTile(spec, Number(z), Number(x), Number(y), REPROJECT_TILE_SIZE, abortController.signal);
    return { data: bitmap ?? await emptyTile() };
}
