/**
 * Tests for the shared vector-tile feature assembly.
 *
 * The cases that matter are the two that look alike and must not be confused:
 * a world copy (same feature, drawn again because the map shows more than one
 * world) has to disappear, while a feature a tile border cut in half has to
 * survive as both halves and be stitched back together.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleTileFeatures as assemble, countTileFeatures, normalizeGeometryWrap, type TileFeatureRecord } from '../src/map/vector-tile-features';

/** Every case here also checks the count: it must equal what the assembly returns. */
const assembleTileFeatures = (records: TileFeatureRecord[]): GeoJSON.FeatureCollection => {
    const out = assemble(records);
    assert.equal(countTileFeatures(records), out.features.length);
    return out;
};

const square = (w: number, s: number, e: number, n: number): GeoJSON.Polygon => ({
    type: 'Polygon',
    coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]],
});

const record = (
    geometry: GeoJSON.Geometry,
    tile: TileFeatureRecord['tile'],
    props: Record<string, unknown>,
    id?: string | number,
): TileFeatureRecord => ({
    feature: { type: 'Feature', geometry, properties: props },
    tile,
    id,
});

test('world copies of the same tile collapse to one feature', () => {
    // MapLibre reports canonical tile coords, so both copies of Japan arrive
    // with identical tile and identical geometry.
    const geom = square(135, 34, 140, 38);
    const tile = { z: 2, x: 3, y: 1 };
    const out = assembleTileFeatures([
        record(geom, tile, { name: 'JP' }, 1),
        record(geom, tile, { name: 'JP' }, 1),
        record(geom, tile, { name: 'JP' }, 1),
    ]);
    assert.equal(out.features.length, 1);
});

test('world copies shifted a whole world apart also collapse', () => {
    // OpenLayers serialises a wrapped copy at its shifted longitude.
    const tile = { z: 2, x: 3, y: 1 };
    const out = assembleTileFeatures([
        record(square(135, 34, 140, 38), tile, { name: 'JP' }, 1),
        record(square(135 - 360, 34, 140 - 360, 38), tile, { name: 'JP' }, 1),
        record(square(135 + 360, 34, 140 + 360, 38), tile, { name: 'JP' }, 1),
    ]);
    assert.equal(out.features.length, 1);
    const [w] = (out.features[0].geometry as GeoJSON.Polygon).coordinates[0][0];
    assert.ok(w >= -180 && w <= 180, `expected unwrapped longitude, got ${w}`);
});

test('duplicates without an id are still recognised', () => {
    const geom = square(10, 10, 20, 20);
    const tile = { z: 4, x: 8, y: 5 };
    const out = assembleTileFeatures([
        record(geom, tile, { name: 'x' }),
        record(geom, tile, { name: 'x' }),
    ]);
    assert.equal(out.features.length, 1);
});

test('two halves split by a tile border are merged, not deduplicated', () => {
    // z=1 tile boundary sits at longitude 0; a feature straddling it arrives
    // once per tile with the same id but different geometry.
    const west = { z: 1, x: 0, y: 0 };
    const east = { z: 1, x: 1, y: 0 };
    const out = assembleTileFeatures([
        record(square(-10, 10, 0, 20), west, { name: 'split' }, 7),
        record(square(0, 10, 10, 20), east, { name: 'split' }, 7),
    ]);
    assert.equal(out.features.length, 1);
    const geom = out.features[0].geometry as GeoJSON.Polygon;
    const lons = geom.coordinates[0].map(c => c[0]);
    assert.equal(Math.min(...lons), -10);
    assert.equal(Math.max(...lons), 10);
});

test('neighbouring features with different attributes are kept apart', () => {
    const west = { z: 1, x: 0, y: 0 };
    const east = { z: 1, x: 1, y: 0 };
    const out = assembleTileFeatures([
        record(square(-10, 10, 0, 20), west, { name: 'a' }, 1),
        record(square(0, 10, 10, 20), east, { name: 'b' }, 2),
    ]);
    assert.equal(out.features.length, 2);
});

test('records without tile info are deduplicated but not clipped or merged', () => {
    const geom = square(10, 10, 20, 20);
    const out = assembleTileFeatures([
        { feature: { type: 'Feature', geometry: geom, properties: { a: 1 } }, id: 3 },
        { feature: { type: 'Feature', geometry: geom, properties: { a: 1 } }, id: 3 },
        { feature: { type: 'Feature', geometry: square(20, 10, 30, 20), properties: { a: 1 } }, id: 3 },
    ]);
    assert.equal(out.features.length, 2);
});

test('the same source layer name is required for a duplicate to collapse', () => {
    const geom = square(10, 10, 20, 20);
    const tile = { z: 4, x: 8, y: 5 };
    const out = assembleTileFeatures([
        { feature: { type: 'Feature', geometry: geom, properties: {} }, tile, sourceLayer: 'water', id: 1 },
        { feature: { type: 'Feature', geometry: geom, properties: {} }, tile, sourceLayer: 'landuse', id: 1 },
    ]);
    assert.equal(out.features.length, 2);
});

test('geometry crossing the antimeridian is shifted whole, never torn', () => {
    // Continuous coordinates running past 180 must stay continuous.
    const geom = square(175, 10, 185, 20);
    const shifted = normalizeGeometryWrap(geom) as GeoJSON.Polygon;
    assert.deepEqual(shifted.coordinates, geom.coordinates);
});

test('an empty input yields an empty collection', () => {
    assert.deepEqual(assembleTileFeatures([]), { type: 'FeatureCollection', features: [] });
});

test('a feature spanning more than two tiles is assembled whole, not in pieces', () => {
    // The case pairwise merging cannot do, and the reason it matters: every
    // surviving piece carries the *whole* feature's attributes, so a country
    // left in five pieces has its population counted five times by anything
    // that reads this collection.
    //
    // Four z=2 tiles in a row across the northern hemisphere; the feature runs
    // through all of them.
    const tiles = [0, 1, 2, 3].map(x => ({ z: 2, x, y: 1 }));
    const out = assembleTileFeatures(tiles.map((tile, i) =>
        record(square(-180 + i * 90, 10, -90 + i * 90, 20), tile, { name: 'wide', pop: 100 }, 42),
    ));

    assert.equal(out.features.length, 1);
    const lons: number[] = [];
    const walk = (c: unknown): void => {
        if (typeof (c as number[])[0] === 'number') { lons.push((c as number[])[0]); return; }
        for (const part of c as unknown[]) walk(part);
    };
    walk((out.features[0].geometry as GeoJSON.Polygon).coordinates);
    assert.equal(Math.min(...lons), -180);
    assert.equal(Math.max(...lons), 180);
    assert.equal(out.features[0].properties?.pop, 100);
});

test('pieces are grouped whatever order they arrive in', () => {
    // Union-find, not a single forward pass: the middle piece arriving last
    // must still pull the two ends into one group.
    const tiles = [0, 1, 2].map(x => ({ z: 2, x, y: 1 }));
    const parts = [0, 2, 1].map(i =>
        record(square(-180 + i * 90, 10, -90 + i * 90, 20), tiles[i], { name: 'wide' }, 9),
    );
    const out = assembleTileFeatures(parts);
    assert.equal(out.features.length, 1);
});

test('separate features that merely share a tile edge are not fused', () => {
    // Same properties, but neither touches the other: grouping is transitive
    // over *touching* pieces only, never over everything that looks alike.
    const west = { z: 1, x: 0, y: 0 };
    const east = { z: 1, x: 1, y: 0 };
    const out = assembleTileFeatures([
        record(square(-40, 10, -30, 20), west, { name: 'same' }, 1),
        record(square(30, 10, 40, 20), east, { name: 'same' }, 2),
    ]);
    assert.equal(out.features.length, 2);
});

test('a line cut by a tile border is one feature, with both parts', () => {
    // Union is for areas: it threw on a line, and the map then answered with no features at all.
    const line = (a: number, b: number): GeoJSON.LineString => ({ type: 'LineString', coordinates: [[a, 10], [b, 10]] });
    const out = assembleTileFeatures([
        record(line(-10, 0), { z: 1, x: 0, y: 0 }, { road: 'A1' }, 5),
        record(line(0, 10), { z: 1, x: 1, y: 0 }, { road: 'A1' }, 5),
        record(line(20, 30), { z: 1, x: 1, y: 0 }, { road: 'A2' }, 6),
    ]);
    assert.equal(out.features.length, 2);
    assert.deepEqual(out.features[0].geometry, { type: 'MultiLineString', coordinates: [[[-10, 10], [0, 10]], [[0, 10], [10, 10]]] });
    assert.equal(out.features[0].properties?.road, 'A1');
});

test('a point in the margin of the next tile counts once; alike points stay apart', () => {
    const west = { z: 1, x: 0, y: 0 }, east = { z: 1, x: 1, y: 0 };
    const at = (x: number): GeoJSON.Point => ({ type: 'Point', coordinates: [x, 10] });
    const out = assembleTileFeatures([
        record(at(0.5), west, { kind: 'tree' }), // the margin copy
        record(at(0.5), east, { kind: 'tree' }),
        record(at(0), west, { kind: 'bush' }), // exactly on the border
        record(at(0), east, { kind: 'bush' }),
        record(at(-40), west, { kind: 'tree' }), // another tree
    ]);
    assert.deepEqual(out.features.map((f) => (f.geometry as GeoJSON.Point).coordinates[0]).sort((a, b) => a - b), [-40, 0, 0.5]);
});
