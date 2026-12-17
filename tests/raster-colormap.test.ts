/** Colours by value for rasters: the published tables, the released `renders`, and what a value then looks like. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { colormapClass, cleanRender, collectionRenders, colormapLegend, rampBetween, valueColorer } from '../src/utils/raster-colormap';
import { cogColormap, cogColormapUrl } from '../src/map/archive-urls';

const LOWEST = -3.4028234663852886e38;

test('match, step and interpolate give a value its colour', () => {
    const match = valueColorer({ type: 'match', stops: [{ value: 0.1, color: '#ff0000' }, { value: 2, color: '#00ff0080' }] });
    assert.deepEqual(match(Math.fround(0.1)), [255, 0, 0, 255]); // as a Float32 band holds it
    assert.deepEqual(match(2), [0, 255, 0, 128]);
    assert.deepEqual(match(3), [0, 0, 0, 0]);

    const step = valueColorer({ type: 'step', stops: [{ value: 0, color: '#111111' }, { value: 10, color: '#222222' }] });
    assert.deepEqual([step(-1), step(0), step(9.99), step(10), step(NaN)].map((c) => c[0]), [0, 17, 17, 34, 0]);

    const blend = valueColorer({ type: 'interpolate', stops: [{ value: 0, color: '#000000' }, { value: 10, color: '#640000' }] });
    assert.deepEqual([blend(-5), blend(5), blend(50)].map((c) => c[0]), [0, 50, 100]);
});

test('a table survives its url, whatever its titles hold', () => {
    const render = cleanRender({ type: 'match', band: 2, nodata: 255, stored: true, stops: [{ value: 1, color: '#e39d29', title: 'Wegen & water: 50% #1/2?' }] })!;
    const url = cogColormapUrl('https://host/a.tif', render);
    assert.deepEqual(cogColormap(url), render);
    assert.equal(url.split('#').length, 2);
    assert.equal(cogColormap('cog://https://host/a.tif#color:BrewerGreens9,0,1'), null);
    assert.equal(cogColormap('cog://https://host/a.tif#colormap:%7Bnot'), null);
});

test('values that are no colour, number or type are left out', () => {
    assert.equal(cleanRender({ type: 'expression', stops: [{ value: 1, color: '#fff' }] }), undefined);
    assert.equal(cleanRender({ type: 'match', stops: [{ value: 1, color: 'url(x)' }, { value: 'a', color: '#fff' }] }), undefined);
});

test('pg:renders wins, its default first, with scale and offset applied', () => {
    const renders = collectionRenders({
        renders: { default: { assets: ['data'], rescale: [[0, 1]] } },
        'pg:renders': {
            a: { assets: ['data'], title: 'A', colormap: { type: 'step', stops: [{ value: 0, color: '#111111' }] } },
            b: { assets: ['data'], title: 'B', default: true, colormap: { type: 'step', stops: [{ value: 0, color: '#222222' }] } },
        },
    }, 'data', {});
    assert.deepEqual(renders.map((r) => [r.key, r.title, r.isDefault, r.render.stored]), [['b', 'B', true, undefined], ['a', 'A', false, undefined]]);
});

test('the released render extension: colour tables, named ramps, bands, nodata, reversed range', () => {
    const renders = collectionRenders({
        renders: {
            classes: { assets: ['data'], bidx: [1], colormap: { 1: [227, 157, 41, 255], 10: [0, 104, 55, 0] }, nodata: 255 },
            chance: { assets: ['data'], bidx: [2], colormap_name: 'viridis', rescale: [[0, 250]] },
            fwi: { colormap_name: 'rdylgn', rescale: [[50, 0]] },
            steps: { colormap: [[[0, 5], '#111111'], [[5, 8], '#222222'], [[10, 12], '#333333']] },
            rgb: { assets: ['data'], bidx: [1, 2, 3], rescale: [[0, 255], [0, 255], [0, 255]] },
            overview: { assets: ['overview'], colormap_name: 'viridis', rescale: [[0, 1]] },
            sum: { assets: ['data'], expression: 'b1+b2', rescale: [[0, 1]] },
        },
    }, 'data', {});
    assert.deepEqual(renders.map((r) => r.key), ['classes', 'chance', 'fwi', 'steps']);
    const [classes, chance, fwi, steps] = renders.map((r) => r.render);
    assert.equal(renders[0].isDefault, true);
    assert.deepEqual(classes, { type: 'match', stops: [{ value: 1, color: '#e39d29' }, { value: 10, color: '#00683700' }], nodata: 255, stored: true });
    assert.equal(chance.band, 2);
    assert.deepEqual([valueColorer(chance)(0), valueColorer(chance)(250)], [[0x44, 0x01, 0x54, 255], [0xfd, 0xe7, 0x25, 255]]);
    // 50 is the low end of the ramp (red), 0 the high end (green).
    assert.deepEqual([valueColorer(fwi)(50), valueColorer(fwi)(0)], [[0xa5, 0x00, 0x26, 255], [0x00, 0x68, 0x37, 255]]);
    assert.deepEqual([4, 5, 9, 11, 12].map((v) => valueColorer(steps)(v)[0]), [0x11, 0x22, 0, 0x33, 0]);
});

test('classes with colours stand in for a missing colour table', () => {
    const renders = collectionRenders({}, 'data', {
        'classification:classes': [{ value: 0, name: 'other', nodata: true, color_hint: 'FFFFFF' }, { value: 2, name: 'water', title: 'Water', color_hint: '0000FF' }],
    });
    assert.deepEqual(renders[0].render, { type: 'match', stops: [{ value: 2, color: '#0000FF', title: 'Water' }], stored: true });
});

test('the legend names a class by its title, else its value or range, and skips gaps', () => {
    assert.deepEqual(colormapLegend({ type: 'step', stops: [
        { value: LOWEST, color: '#111111' }, { value: 5, color: '#222222' }, { value: 7.5, color: '#00000000' }, { value: 9, color: '#333333', title: 'Hoog' }, { value: 12, color: '#444444' },
    ] }).map((r) => r.label), ['< 5', '5 – 7.5', 'Hoog', '≥ 12']);
    assert.deepEqual(colormapLegend({ type: 'match', stops: [{ value: 3, color: '#111111' }] }), [{ label: '3', color: '#111111' }]);
});

test('an unknown ramp is grey, and a range without length is none', () => {
    assert.deepEqual(rampBetween('ftw_density', 0, 10)?.stops.map((s) => s.color), ['#000000', '#ffffff']);
    assert.equal(rampBetween('viridis', 3, 3), undefined);
    assert.equal(rampBetween('viridis', undefined as never, 3), undefined);
});

test('a value is named as the legend names its class', () => {
    const match = { type: 'match' as const, stops: [{ value: 0.1, color: '#ff0000', title: 'Settlements' }, { value: 2, color: '#00ff00' }] };
    assert.equal(colormapClass(match, Math.fround(0.1)), 'Settlements');
    assert.equal(colormapClass(match, 2), undefined, 'a class without a title is its value');
    assert.equal(colormapClass(match, 3), undefined);
    const step = { type: 'step' as const, stops: [{ value: 0, color: '#ff0000' }, { value: 10, color: '#00ff00', title: 'High' }, { value: 20, color: '#00000000' }] };
    assert.deepEqual([-1, 0, 9.9, 10, 25].map((v) => colormapClass(step, v)), [undefined, '0 – 10', '0 – 10', 'High', undefined]);
    assert.equal(colormapClass({ ...step, type: 'interpolate' }, 5), undefined);
});
