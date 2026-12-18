import type { IMapState, StateSource } from './IMapState';

interface PendingStore {
    getState(): IMapState;
    dispatch(state: Partial<IMapState>, source: StateSource): void;
}

/** Work that is done sooner than this is not reported: nobody waits for it. */
const REPORT_AFTER_MS = 100;
/** Kept on this much longer, so the engine's own busy signal has begun before this one ends. */
const HANDOVER_MS = 100;

/**
 * Counts a layer in `layersPending` while it is being prepared.
 *
 * A layer may have to read its collection, style or capabilities before the engine is given
 * anything, and until then `mapBusy` says the map is idle. The count is kept apart from
 * `mapBusy` because the engines clear that one whenever they happen to become idle, which a
 * map waiting for such a document does at once.
 */
export async function whileLayerPending<T>(store: PendingStore, work: () => Promise<T>): Promise<T> {
    const count = (by: number) => store.dispatch({ layersPending: store.getState().layersPending + by }, 'UI');
    let reported = false;
    const timer = setTimeout(() => {
        reported = true;
        count(1);
    }, REPORT_AFTER_MS);
    try {
        return await work();
    } finally {
        clearTimeout(timer);
        if (reported) setTimeout(() => count(-1), HANDOVER_MS);
    }
}
