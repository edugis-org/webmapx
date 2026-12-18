import test from 'node:test';
import assert from 'node:assert/strict';

import { MapStateStore } from '../src/store/map-state-store';
import { whileLayerPending } from '../src/store/pending-layers';

const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test('a layer that has to read something first is pending until just after it is added', async () => {
    const store = new MapStateStore();
    const adding = whileLayerPending(store, async () => { await tick(250); return true; });
    await tick(170);
    assert.equal(store.getState().layersPending, 1);
    assert.equal(await adding, true);
    assert.equal(store.getState().layersPending, 1, 'stays on until the engine can report for itself');
    await tick(160);
    assert.equal(store.getState().layersPending, 0);
});

test('a layer that is added at once changes no state', async () => {
    const store = new MapStateStore();
    let changes = 0;
    store.subscribe(() => { changes += 1; });
    await whileLayerPending(store, async () => true);
    await tick(250);
    assert.equal(changes, 0);
});

test('the count follows several layers, and a failing one does not leave it on', async () => {
    const store = new MapStateStore();
    const failing = assert.rejects(whileLayerPending(store, async () => { await tick(200); throw new Error('gone'); }), /gone/);
    const slow = whileLayerPending(store, () => tick(600));
    await tick(150);
    assert.equal(store.getState().layersPending, 2);
    await failing;
    await tick(170);
    assert.equal(store.getState().layersPending, 1);
    await slow;
    await tick(160);
    assert.equal(store.getState().layersPending, 0);
});
