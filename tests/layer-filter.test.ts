import test from 'node:test';
import assert from 'node:assert/strict';

import {
    carriesFilter, conditionExpression, fieldsOf, filterCollection, filterExpression, isComplete, layerSourceRefs, operatorsFor,
    readAppliedFilter, readFilter, replaceFilter, sourceSharedWith,
    type FieldKind, type FilterCondition, type FilterOperator, type LayerFilter,
} from '../src/utils/layer-filter';
import { matchesFilter } from '../src/utils/maplibre-expression-evaluator';

const on = (kind: FieldKind, operator: FilterOperator, value = ''): FilterCondition => ({ field: 'f', kind, operator, value });
const passes = (condition: FilterCondition, f: unknown): boolean =>
    matchesFilter(conditionExpression(condition), {
        geometry: { type: 'Polygon' }, properties: f === undefined ? {} : { f },
    });

test('text is compared without regard to case', () => {
    assert.equal(passes(on('string', '==', 'amsterdam'), 'Amsterdam'), true);
    assert.equal(passes(on('string', '!=', 'amsterdam'), 'Amsterdam'), false);
    assert.equal(passes(on('string', 'contains', 'STER'), 'Amsterdam'), true);
    assert.equal(passes(on('string', '!contains', 'ster'), 'Utrecht'), true);
    assert.equal(passes(on('string', 'startsWith', 'ams'), 'Amsterdam'), true);
    assert.equal(passes(on('string', 'startsWith', 'ams'), 'Am'), false);
    assert.equal(passes(on('string', 'endsWith', 'DAM'), 'Amsterdam'), true);
    assert.equal(passes(on('string', 'endsWith', 'rotterdam'), 'dam'), false);
});

test('numbers compare as numbers, also when the data holds them as text', () => {
    assert.equal(passes(on('number', '>', '9'), 10), true);
    assert.equal(passes(on('mixed', '>', '9'), '10'), true);
    assert.equal(passes(on('number', '==', '10'), 10), true);
    assert.equal(passes(on('number', '<=', '10'), 11), false);
});

test('a missing, empty or non-numeric value never passes a number test', () => {
    for (const value of [undefined, null, '', 'n/a']) {
        for (const operator of ['<', '<=', '>', '>=', '=='] as const) {
            assert.equal(passes(on('mixed', operator === '==' ? '<' : operator, '0'), value), false, `${operator} ${String(value)}`);
        }
    }
    assert.equal(passes(on('number', '==', '0'), null), false);
});

test('no value means missing or null', () => {
    assert.equal(passes(on('string', 'null'), undefined), true);
    assert.equal(passes(on('string', 'null'), null), true);
    assert.equal(passes(on('string', '!null'), 'x'), true);
    assert.equal(passes(on('string', '!null'), undefined), false);
});

test('booleans', () => {
    assert.equal(passes(on('boolean', '==', 'true'), true), true);
    assert.equal(passes(on('boolean', '==', 'false'), true), false);
});

test('every offered operator gives an expression that compiles', () => {
    for (const kind of ['string', 'number', 'boolean', 'mixed'] as const) {
        for (const operator of operatorsFor(kind)) {
            const condition = on(kind, operator, kind === 'boolean' ? 'true' : '1');
            assert.equal(isComplete(condition), true);
            assert.equal(typeof passes(condition, kind === 'number' ? 1 : 'a'), 'boolean');
        }
    }
});

const FILTER: LayerFilter = { match: 'all', conditions: [{ field: 'pop', kind: 'number', operator: '>', value: '5' }] };

test('the filter goes on top of the one a sublayer has, old style or new', () => {
    for (const own of [['==', 'kind', 'city'], ['==', ['get', 'kind'], 'city']]) {
        const [sub] = replaceFilter([{ id: 'a', filter: own }], null, FILTER);
        const check = (properties: Record<string, unknown>) =>
            matchesFilter(sub.filter, { geometry: { type: 'Point' }, properties });
        assert.equal(check({ kind: 'city', pop: 9 }), true);
        assert.equal(check({ kind: 'city', pop: 1 }), false);
        assert.equal(check({ kind: 'town', pop: 9 }), false);
    }
});

test('changing and clearing the filter leaves the sublayer\'s own', () => {
    const own = ['==', ['get', 'kind'], 'city'];
    const start = [{ id: 'a', filter: own }, { id: 'b' }];
    const filtered = replaceFilter(start, null, FILTER);
    assert.equal(carriesFilter(filtered, FILTER), true);
    const other: LayerFilter = { ...FILTER, match: 'any' };
    const changed = replaceFilter(filtered, FILTER, other);
    assert.deepEqual(changed[1].filter, filterExpression(other));
    assert.deepEqual(replaceFilter(changed, other, null), start);
    assert.equal(carriesFilter(start, FILTER), false);
});

test('a filter for one tile sublayer leaves the others alone', () => {
    const scoped: LayerFilter = { ...FILTER, sourceLayer: 'places' };
    const subs = replaceFilter([{ id: 'a', 'source-layer': 'places' }, { id: 'b', 'source-layer': 'roads' }], null, scoped);
    assert.ok(subs[0].filter);
    assert.equal('filter' in subs[1], false);
});

test('fields are read with their kinds and values', () => {
    const fields = fieldsOf([
        { properties: { n: 2, s: 'b', m: 1, e: null } },
        { properties: { n: 10, s: 'a', m: 'x', e: null } },
    ]);
    assert.deepEqual(fields.map((f) => [f.name, f.kind, f.values]), [
        ['n', 'number', ['2', '10']], ['s', 'string', ['a', 'b']], ['m', 'mixed', ['1', 'x']], ['e', 'mixed', []],
    ]);
});

test('a filter survives a permalink, and nonsense does not', () => {
    assert.deepEqual(readFilter(JSON.parse(JSON.stringify(FILTER))), FILTER);
    assert.equal(readFilter({ conditions: [{ field: 'a', kind: 'string', operator: 'drop', value: 'x' }] }), null);
    assert.equal(readFilter('x'), null);
});

test('a collection keeps only the features that pass', () => {
    const fc: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: ['Egypt', 'Chad', 'egypt'].map((name) => ({
        type: 'Feature', properties: { name }, geometry: { type: 'Point', coordinates: [0, 0] },
    })) };
    const filter: LayerFilter = { match: 'all', conditions: [{ field: 'name', kind: 'string', operator: '==', value: 'Egypt' }] };
    assert.deepEqual(filterCollection(fc, filter).features.map((f) => f.properties?.name), ['Egypt', 'egypt']);
    assert.equal(fc.features.length, 3, 'the input is left alone');
});

test('a source is shared only when another layer names it', () => {
    const mapLayers = {
        a: { sourceId: 'countries' },
        b: { sourceId: 'countries' },
        c: { sublayers: [{ source: 'countries' }] },
    };
    assert.deepEqual(layerSourceRefs('c', mapLayers.c), [{ key: 'countries', engineId: 'c:countries' }]);
    assert.equal(sourceSharedWith('countries', 'a', mapLayers), true);
    assert.equal(sourceSharedWith('countries', 'a', { a: mapLayers.a, c: mapLayers.c }), false, "a composite's source is its own");
});

test('an applied filter survives a permalink round trip, and a broken one is refused', () => {
    const filter: LayerFilter = { match: 'any', conditions: [{ field: 'pop', kind: 'number', operator: '>', value: '5' }] };
    const roundTrip = (v: unknown) => readAppliedFilter(JSON.parse(JSON.stringify(v)));
    assert.deepEqual(roundTrip({ filter, mode: 'layer', from: 'countries' }), { filter, mode: 'layer', from: 'countries' });
    assert.deepEqual(roundTrip({ filter, mode: 'data' }), { filter, mode: 'data' });
    assert.equal(roundTrip({ filter, mode: 'layer' }), null, 'a new layer without its original cannot be rebuilt');
    assert.equal(roundTrip({ mode: 'data' }), null);
});
