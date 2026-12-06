/**
 * The main-thread side of the reprojection worker: a small pool, and requests
 * that can be cancelled when the engine no longer wants the tile (a pan past
 * it), so a fast pan does not leave a queue of renders nobody will see.
 *
 * Neighbouring tiles go to the same worker — routed by their 2×2 block — so
 * the source tiles they share are fetched and decoded once, in that worker's
 * cache, instead of once per worker.
 */
import type { ReprojectSourceSpec, ReprojectWorkerRequest, ReprojectWorkerResponse } from '../../workers/reproject.worker';

interface Pending {
    worker: Worker;
    resolve: (bitmap: ImageBitmap | null) => void;
    reject: (error: Error) => void;
}

const POOL_SIZE = Math.max(1, Math.min(4, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 4) / 2)));

let pool: Worker[] | null = null;
const pending = new Map<number, Pending>();
let nextId = 1;

function workers(): Worker[] {
    if (!pool) {
        pool = Array.from({ length: POOL_SIZE }, () => {
            const worker = new Worker(new URL('../../workers/reproject.worker.ts', import.meta.url), { type: 'module' });
            worker.onmessage = (event: MessageEvent<ReprojectWorkerResponse>) => {
                const request = pending.get(event.data.id);
                if (!request) return;
                pending.delete(event.data.id);
                if (event.data.error !== undefined) request.reject(new Error(event.data.error));
                else request.resolve(event.data.bitmap ?? null);
            };
            worker.onerror = (event) => {
                // A worker that failed to load fails every request routed to it, rather than hanging them.
                for (const [id, request] of pending) {
                    if (request.worker !== worker) continue;
                    pending.delete(id);
                    request.reject(new Error(`reproject worker failed: ${event.message}`));
                }
            };
            return worker;
        });
    }
    return pool;
}

/**
 * The reprojected Web Mercator tile z/x/y, or null where the source has
 * nothing (outside its bounds, or only 404s). Rejects with an AbortError when
 * `signal` aborts.
 */
export function requestReprojectedTile(
    spec: ReprojectSourceSpec, z: number, x: number, y: number, tileSize: number, signal?: AbortSignal,
): Promise<ImageBitmap | null> {
    const all = workers();
    const worker = all[((x >> 1) * 31 + (y >> 1) + z * 17) % all.length];
    const id = nextId++;
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException('Tile request aborted', 'AbortError'));
            return;
        }
        pending.set(id, { worker, resolve, reject });
        signal?.addEventListener('abort', () => {
            if (!pending.delete(id)) return;
            worker.postMessage({ type: 'cancel', id } satisfies ReprojectWorkerRequest);
            reject(new DOMException('Tile request aborted', 'AbortError'));
        }, { once: true });
        worker.postMessage({ type: 'tile', id, spec, z, x, y, tileSize } satisfies ReprojectWorkerRequest);
    });
}
