/**
 * `reproject://` sources: raster tiles in another CRS, addressed through an OGC
 * TileMatrixSet. Everything here fails silently in a browser — a grid a level
 * off or an origin a tile off draws plausible imagery in the wrong place, a
 * missing extent turns a zoom to California into requests to a Dutch server —
 * so the grid arithmetic is pinned against what the topotijdreis services
 * themselves publish (MapServer?f=json, December 2026).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
    formatReprojectUrl, isReprojectUrl, mapReprojectUrlAddresses, parseReprojectUrl,
} from '../src/map/reproject/reproject-url';
import {
    epsgCodeOf, loadTileMatrixSet, mercatorMaxZoom, parseTileMatrixSet, truncateTileGrid, wellKnownTileMatrixSet,
} from '../src/map/reproject/tile-matrix-set';
import { ensureSourceProjection, olTileGridFor, sourceTileUrl } from '../src/map/reproject/ol-grid';
import { transform } from 'ol/proj';
import { parseAndValidateConfig } from '../src/config/loader';
import { validateConfig } from '../src/config/validator';

// Tests run bundled from a temp directory, so fixtures are found from the repository root.
const fixture = (name: string) => JSON.parse(readFileSync(path.join(process.cwd(), 'tests/fixtures/reproject', name), 'utf8'));
const TOPO = fixture('tms/arcgis-rd-topotijdreis.json');
const AERIAL = fixture('tms/arcgis-rd-dutch-scheme.json');

const TEMPLATE = 'https://tiles.arcgis.com/tiles/x/arcgis/rest/services/Historische_tijdreis_1900/MapServer/WMTS/tile/1.0.0/Historische_tijdreis_1900/default/default028mm/{z}/{y}/{x}';

// --- url -----------------------------------------------------------------------------------

test('a reproject url names its template, tile matrix set and deepest level', () => {
    assert.deepEqual(parseReprojectUrl(`reproject://${TEMPLATE}#tms=tms/topo.json&maxlevel=11`), {
        template: TEMPLATE, tms: 'tms/topo.json', maxLevel: '11',
    });
    assert.deepEqual(parseReprojectUrl(`reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad`), {
        template: TEMPLATE, tms: 'NetherlandsRDNewQuad',
    });
});

test('a reproject url without a tile matrix set is not one an engine can draw', () => {
    assert.equal(parseReprojectUrl(`reproject://${TEMPLATE}`), null);
    assert.equal(parseReprojectUrl(`reproject://${TEMPLATE}#maxlevel=11`), null);
    assert.equal(parseReprojectUrl(TEMPLATE), null);
    assert.equal(isReprojectUrl(TEMPLATE), false);
});

test('formatting reads back as the same url, the tms path unescaped', () => {
    const url = formatReprojectUrl({ template: TEMPLATE, tms: 'https://example.org/tms/topo.json', maxLevel: '11' });
    assert.equal(url, `reproject://${TEMPLATE}#tms=https://example.org/tms/topo.json&maxlevel=11`);
    assert.deepEqual(parseReprojectUrl(url), { template: TEMPLATE, tms: 'https://example.org/tms/topo.json', maxLevel: '11' });
});

test('the config loader resolves the template and a tms path against the config, not a well-known id', () => {
    const source = (url: string) => {
        const config = parseAndValidateConfig({
            version: 0,
            map: { type: 'openlayers', center: [5, 52], zoom: 7 },
            layerData: { sources: [{ id: 's', type: 'raster', tiles: [url], bounds: [3, 50, 8, 54] }], layers: [] },
        }, 'test', 'http://example.org/configs/nl/topotijdreis.json');
        return ((config.layerData?.sources as unknown as Array<Record<string, unknown>>)[0].url as string[])[0];
    };
    assert.equal(
        source('reproject://tiles/{z}/{y}/{x}.png#tms=tms/topo.json&maxlevel=11'),
        'reproject://http://example.org/configs/nl/tiles/{z}/{y}/{x}.png#tms=http://example.org/configs/nl/tms/topo.json&maxlevel=11',
    );
    assert.equal(
        source(`reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad`),
        `reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad`,
    );
});

test('mapping addresses leaves anything that is not a valid reproject url alone', () => {
    const upper = (s: string) => s.toUpperCase();
    assert.equal(mapReprojectUrlAddresses('reproject://no-fragment', upper), 'reproject://no-fragment');
});

// --- tile matrix set -----------------------------------------------------------------------

test('the CRS is read from every spelling a TMS document uses', () => {
    assert.equal(epsgCodeOf('http://www.opengis.net/def/crs/EPSG/0/28992'), 'EPSG:28992');
    assert.equal(epsgCodeOf('urn:ogc:def:crs:EPSG::28992'), 'EPSG:28992');
    assert.equal(epsgCodeOf('urn:ogc:def:crs:EPSG:6.18:28992'), 'EPSG:28992');
    assert.equal(epsgCodeOf('EPSG:3857'), 'EPSG:3857');
    assert.equal(epsgCodeOf('[EPSG:28992]'), 'EPSG:28992');
    assert.equal(epsgCodeOf({ uri: 'http://www.opengis.net/def/crs/EPSG/0/28992' }), 'EPSG:28992');
    assert.equal(epsgCodeOf('http://www.opengis.net/def/crs/OGC/1.3/CRS84'), null);
});

test('the topotijdreis map grid is what its ArcGIS services publish', () => {
    const grid = parseTileMatrixSet(TOPO);
    assert.equal(grid.crs, 'EPSG:28992');
    assert.equal(grid.resolutions.length, 12);
    assert.equal(grid.resolutions[0], 3251.206502413005);
    assert.ok(Math.abs(grid.resolutions[11] - 1.5875031750063502) < 1e-9);
    assert.deepEqual(grid.origins[0], [-30515500, 31112400]);
    assert.deepEqual(grid.tileSizes[0], [256, 256]);
    assert.deepEqual(grid.matrixIds.slice(0, 3), ['0', '1', '2']);
});

test('the aerial photo grid shares RD and cell sizes with the maps but not the origin', () => {
    const topo = parseTileMatrixSet(TOPO);
    const aerial = parseTileMatrixSet(AERIAL);
    assert.deepEqual(aerial.origins[0], [-285401.92, 903401.92]);
    assert.notDeepEqual(aerial.origins[0], topo.origins[0]);
    assert.deepEqual(aerial.resolutions.slice(0, 12), topo.resolutions);
    assert.equal(aerial.resolutions.length, 20);
});

test('ArcGIS RD is not NetherlandsRDNewQuad, despite the shared origin', () => {
    const quad = wellKnownTileMatrixSet('NetherlandsRDNewQuad');
    assert.ok(quad);
    assert.deepEqual(quad.origins[0], parseTileMatrixSet(AERIAL).origins[0]);
    assert.equal(quad.resolutions[0], 3440.64);
    assert.notEqual(quad.resolutions[0], parseTileMatrixSet(AERIAL).resolutions[0]);
});

test('northing-first axes are swapped into easting/northing', () => {
    const doc = {
        crs: 'EPSG:28992', orderedAxes: ['N', 'E'],
        tileMatrices: [{ id: '0', cellSize: 100, pointOfOrigin: [903401.92, -285401.92], tileWidth: 256, tileHeight: 256 }],
    };
    assert.deepEqual(parseTileMatrixSet(doc).origins[0], [-285401.92, 903401.92]);
});

test('a level without cellSize takes it from the scale denominator and the standard 0.28 mm pixel', () => {
    const doc = { crs: 'EPSG:28992', tileMatrices: [{ id: '0', scaleDenominator: 12288000, pointOfOrigin: [0, 0] }] };
    assert.ok(Math.abs(parseTileMatrixSet(doc).resolutions[0] - 3440.64) < 1e-9);
});

test('levels are ordered coarsest first whatever order the document lists them in', () => {
    const doc = {
        crs: 'EPSG:28992',
        tileMatrices: [
            { id: 'fine', cellSize: 1, pointOfOrigin: [0, 0] },
            { id: 'coarse', cellSize: 4, pointOfOrigin: [0, 0] },
            { id: 'mid', cellSize: 2, pointOfOrigin: [0, 0] },
        ],
    };
    assert.deepEqual(parseTileMatrixSet(doc).matrixIds, ['coarse', 'mid', 'fine']);
});

test('a grid no engine could place correctly is refused, naming why', () => {
    const matrix = { id: '0', cellSize: 1, pointOfOrigin: [0, 0] };
    assert.throws(() => parseTileMatrixSet({ crs: 'http://www.opengis.net/def/crs/OGC/1.3/CRS84', tileMatrices: [matrix] }), /no EPSG crs/);
    assert.throws(() => parseTileMatrixSet({ crs: 'EPSG:28992', tileMatrices: [] }), /no tileMatrices/);
    assert.throws(() => parseTileMatrixSet({ crs: 'EPSG:28992', tileMatrices: [{ ...matrix, cornerOfOrigin: 'bottomLeft' }] }), /bottomLeft/);
    assert.throws(() => parseTileMatrixSet({ crs: 'EPSG:28992', tileMatrices: [{ id: '0', pointOfOrigin: [0, 0] }] }), /cellSize/);
});

test('maxlevel cuts the grid at the deepest level that has tiles', () => {
    const grid = truncateTileGrid(parseTileMatrixSet(AERIAL), '13');
    assert.equal(grid.resolutions.length, 14);
    assert.equal(grid.matrixIds[grid.matrixIds.length - 1], '13');
    assert.equal(truncateTileGrid(parseTileMatrixSet(AERIAL), undefined).resolutions.length, 20);
    assert.throws(() => truncateTileGrid(parseTileMatrixSet(TOPO), '15'), /not a tile matrix/);
});

test('a well-known id needs no request; a document is read once', async () => {
    let requests = 0;
    const fakeFetch = (async () => { requests++; return new Response(JSON.stringify(TOPO)); }) as typeof fetch;
    assert.equal((await loadTileMatrixSet('NetherlandsRDNewQuad', fakeFetch)).crs, 'EPSG:28992');
    assert.equal(requests, 0);
    await loadTileMatrixSet('http://example.org/once.json', fakeFetch);
    await loadTileMatrixSet('http://example.org/once.json', fakeFetch);
    assert.equal(requests, 1);
});

test('a failed read is not remembered', async () => {
    let fail = true;
    const flaky = (async () => (fail ? new Response('', { status: 503 }) : new Response(JSON.stringify(TOPO)))) as typeof fetch;
    await assert.rejects(loadTileMatrixSet('http://example.org/flaky.json', flaky), /HTTP 503/);
    fail = false;
    assert.equal((await loadTileMatrixSet('http://example.org/flaky.json', flaky)).crs, 'EPSG:28992');
});

test('the Mercator maxzoom shows the finest real level at full detail', () => {
    const lat = 52.2;
    assert.equal(mercatorMaxZoom(truncateTileGrid(parseTileMatrixSet(TOPO), '11'), lat), 16);    // 1.59 m/px
    assert.equal(mercatorMaxZoom(truncateTileGrid(parseTileMatrixSet(AERIAL), '13'), lat), 18);  // 0.40 m/px
    assert.equal(mercatorMaxZoom(truncateTileGrid(parseTileMatrixSet(AERIAL), '15'), lat), 20);  // 0.10 m/px
});

test('a grid that is Web Mercator itself maps onto its own zoom levels', () => {
    const mercator = parseTileMatrixSet({
        crs: 'EPSG:3857',
        tileMatrices: Array.from({ length: 19 }, (_, z) => ({ id: String(z), cellSize: 156543.03392804097 / 2 ** z, pointOfOrigin: [-20037508.34, 20037508.34] })),
    });
    assert.equal(mercatorMaxZoom(mercator, 0), 18);
});

// --- OpenLayers ----------------------------------------------------------------------------

test('a tile url gets the level id, column and row of the source grid', () => {
    const grid = { ...parseTileMatrixSet(TOPO), matrixIds: parseTileMatrixSet(TOPO).matrixIds.map((id) => `L${id}`) };
    assert.equal(sourceTileUrl('t/{z}/{y}/{x}', grid, 6, 2355, 2354), 't/L6/2354/2355');
});

test('the OL grid addresses Amsterdam as the topotijdreis server does', () => {
    ensureSourceProjection('EPSG:28992');
    const grid = olTileGridFor(truncateTileGrid(parseTileMatrixSet(TOPO), '11'));
    // Fetched by hand during the prototype: level 6, row 2354, column 2355 is Amsterdam.
    const amsterdam = transform([4.9, 52.37], 'EPSG:4326', 'EPSG:28992');
    assert.deepEqual(grid.getTileCoordForCoordAndZ(amsterdam, 6), [6, 2355, 2354]);
});

test('bounds limit the grid in the source CRS, so a map elsewhere asks for nothing', () => {
    ensureSourceProjection('EPSG:28992');
    const bounds: [number, number, number, number] = [3.027, 50.547, 7.378, 53.852];
    const grid = olTileGridFor(truncateTileGrid(parseTileMatrixSet(TOPO), '11'), bounds);
    const extent = grid.getExtent();
    const amersfoort = [155000, 463000];
    assert.ok(extent[0] < amersfoort[0] && amersfoort[0] < extent[2] && extent[1] < amersfoort[1] && amersfoort[1] < extent[3]);
    // California, in RD: far outside, so OL derives no tile range there at all.
    const california = transform([-119.4, 36.8], 'EPSG:4326', 'EPSG:28992');
    assert.ok(california[0] < extent[0] || california[0] > extent[2] || california[1] < extent[1] || california[1] > extent[3]);
});

test('a CRS webmapx has no definition of is refused rather than drawn in the wrong place', () => {
    assert.throws(() => ensureSourceProjection('EPSG:999999'), /no proj4 definition/);
});

// --- validator -----------------------------------------------------------------------------

function sourceMessages(source: Record<string, unknown>) {
    const result = validateConfig({
        version: 0,
        map: { type: 'openlayers', center: [5, 52], zoom: 7 },
        layerData: { sources: [{ id: 's', type: 'raster', attribution: 'x', ...source }], layers: [] },
    });
    const mine = (m: { path: string }) => m.path.startsWith('layerData.sources[0]');
    return { errors: result.errors.filter(mine).map((e) => e.message), warnings: result.warnings.filter(mine).map((w) => w.message) };
}

test('the validator accepts a complete reproject source without a word', () => {
    assert.deepEqual(sourceMessages({ tiles: [`reproject://${TEMPLATE}#tms=tms/topo.json&maxlevel=11`], bounds: [3, 50, 8, 54] }), { errors: [], warnings: [] });
});

test('the validator rejects a reproject url without a tile matrix set or placeholders', () => {
    assert.match(sourceMessages({ tiles: [`reproject://${TEMPLATE}`], bounds: [3, 50, 8, 54] }).errors.join(), /tile matrix set/);
    assert.match(sourceMessages({ tiles: ['reproject://https://host/tile.png#tms=NetherlandsRDNewQuad'], bounds: [3, 50, 8, 54] }).errors.join(), /\{z\}, \{x\} and \{y\}/);
});

test('the same url as both tiles and url (as the loader leaves it) is one url, not two', () => {
    const url = `reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad`;
    assert.deepEqual(sourceMessages({ tiles: [url], url: [url], bounds: [3, 50, 8, 54] }).warnings, []);
});

test('the validator warns when a reproject source has no bounds', () => {
    assert.match(sourceMessages({ tiles: [`reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad`] }).warnings.join(), /bounds/);
});

// --- worker planning (MapLibre, Leaflet, Cesium) -------------------------------------------

import { mercatorTileExtent, planTile } from '../src/map/reproject/reproject-core';
import { reprojectProtocol, reprojectSourceUrl } from '../src/map/reproject/maplibre-protocol';

const NL_BOUNDS: [number, number, number, number] = [3.027, 50.547, 7.378, 53.852];

/** The Web Mercator tile holding lon/lat at zoom z. */
function mercatorTileAt(lon: number, lat: number, z: number): [number, number, number] {
    const n = 2 ** z;
    const x = Math.floor(((lon + 180) / 360) * n);
    const rad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
    return [z, x, y];
}

test('a Mercator tile extent is the standard XYZ one', () => {
    assert.deepEqual(mercatorTileExtent(0, 0, 0).map(Math.round), [-20037508, -20037508, 20037508, 20037508]);
    const [minX, minY, maxX, maxY] = mercatorTileExtent(1, 1, 0);
    assert.deepEqual([minX, minY, maxX, maxY].map(Math.round), [0, 0, 20037508, 20037508]);
});

test('a Mercator tile over Amsterdam needs a handful of source tiles at the matching level', () => {
    ensureSourceProjection('EPSG:28992');
    const grid = parseTileMatrixSet(TOPO);
    const olGrid = olTileGridFor(truncateTileGrid(grid, '11'), NL_BOUNDS);
    const [z, x, y] = mercatorTileAt(4.9, 52.37, 14);
    const plan = planTile(olGrid, 'EPSG:28992', z, x, y);
    assert.ok(plan);
    // z14 at 52°N is ~5.9 m/px; the nearest source level is 6.35 m/px (level 9).
    assert.equal(plan.sourceZ, 9);
    assert.ok(plan.sourceTiles.length >= 1 && plan.sourceTiles.length <= 4, `${plan.sourceTiles.length} source tiles`);
});

test('past the last real level the plan keeps answering that level: the upscale', () => {
    ensureSourceProjection('EPSG:28992');
    const olGrid = olTileGridFor(truncateTileGrid(parseTileMatrixSet(AERIAL), '13'), NL_BOUNDS);
    const plan = planTile(olGrid, 'EPSG:28992', ...mercatorTileAt(4.9, 52.37, 21));
    assert.ok(plan);
    assert.equal(plan.sourceZ, 13);
    assert.equal(plan.sourceTiles.length, 1);
});

test('a Mercator tile outside the bounds needs nothing: zero requests over California', () => {
    ensureSourceProjection('EPSG:28992');
    const olGrid = olTileGridFor(truncateTileGrid(parseTileMatrixSet(TOPO), '11'), NL_BOUNDS);
    for (const z of [3, 8, 12, 16]) {
        assert.equal(planTile(olGrid, 'EPSG:28992', ...mercatorTileAt(-119.4, 36.8, z)), null, `z${z}`);
    }
    // And over Paris, near but outside.
    assert.equal(planTile(olGrid, 'EPSG:28992', ...mercatorTileAt(2.35, 48.85, 12)), null);
});

test('MapLibre gets a TileJSON with the bounds and the maxzoom of the finest real level', async () => {
    const url = reprojectSourceUrl(`reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad&maxlevel=13`, NL_BOUNDS);
    assert.match(url, /^reproject:\/\/source\/\d+$/);
    assert.equal(reprojectSourceUrl(`reproject://${TEMPLATE}#tms=NetherlandsRDNewQuad&maxlevel=13`, NL_BOUNDS), url, 'same source, same key');
    const { data } = await reprojectProtocol({ url }, new AbortController()) as { data: Record<string, unknown> };
    assert.deepEqual(data.bounds, NL_BOUNDS);
    assert.equal(data.tileSize, 256);
    assert.equal(data.maxzoom, 18); // NetherlandsRDNewQuad level 13 = 0.42 m/px
    assert.match((data.tiles as string[])[0], /^reproject:\/\/tile\/\d+\/\{z\}\/\{x\}\/\{y\}$/);
});
