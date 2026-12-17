/** A COG in another projection as Web Mercator tiles: every pixel has the value at its own place. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import proj4 from 'proj4';
// @ts-expect-error a plain JavaScript helper, shared with the UI tests
import { geotiff } from '../scripts/ui-tests/lib/geotiff.mjs';
import { openCog } from '../src/map/cog/cog-file';
import { isKnownCrs, isWebMercator } from '../src/map/cog/cog-crs';
import { mosaicOf, sheetsAt } from '../src/map/cog/mosaic';
import { reprojectTile } from '../src/map/cog/reproject-tile';
import { epsgDefinition } from '../src/utils/epsg-definitions';

const HALF_WORLD = 20037508.342789244;
/** Red is the column in the file, so a pixel tells where it came from. */
const render = { type: 'match' as const, stops: Array.from({ length: 256 }, (_, i) => ({ value: i, color: `#${i.toString(16).padStart(2, '0')}0000` })) };

async function withFile(bytes: Buffer, use: (url: string) => Promise<void>) {
    const server = createServer((request, response) => {
        const [, from, to] = /bytes=(\d+)-(\d+)/.exec(request.headers.range ?? '') ?? [null, '0', String(bytes.length - 1)];
        const end = Math.min(Number(to), bytes.length - 1);
        response.writeHead(206, { 'content-range': `bytes ${from}-${end}/${bytes.length}` });
        response.end(bytes.subarray(Number(from), end + 1));
    });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
        await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/a.tif`);
    } finally {
        server.closeAllConnections();
        server.close();
    }
}

for (const { epsg, bbox, tiles } of [
    { epsg: 4326, bbox: [-180, -90, 180, 90], tiles: [[0, 0, 0], [2, 2, 1], [5, 16, 10]] },
    { epsg: 25831, bbox: [250000, 4480000, 550000, 4780000], tiles: [[7, 64, 47], [9, 258, 190]] },
]) {
    test(`EPSG:${epsg}: columns land where the projection puts them`, async () => {
        const size = 256;
        const bytes = geotiff({ epsg, bbox, size, type: 'uint8', value: (column: number, _row: number, n: number) => (column * 256) / n });
        await withFile(bytes, async (url) => {
            const file = await openCog(url);
            assert.equal(file.crs, `EPSG:${epsg}`);
            const toFile = proj4('EPSG:3857', epsgDefinition(file.crs!)!);
            for (const [z, x, y] of tiles) {
                const rgba = await reprojectTile(file, render, z, x, y);
                assert.ok(rgba, `tile ${z}/${x}/${y} is empty`);
                const span = (2 * HALF_WORLD) / 2 ** z;
                let drawn = 0;
                for (let row = 3; row < 256; row += 11) {
                    for (let column = 3; column < 256; column += 11) {
                        const [px, py] = toFile.forward([-HALF_WORLD + (x + (column + 0.5) / 256) * span, HALF_WORLD - (y + (row + 0.5) / 256) * span]);
                        const at = (row * 256 + column) * 4;
                        const expected = ((px - bbox[0]) / (bbox[2] - bbox[0])) * 256;
                        const margin = 2;
                        const inside = expected > margin && expected < 256 - margin && py > bbox[1] + 5 * (bbox[3] - bbox[1]) / 256 && py < bbox[3] - 5 * (bbox[3] - bbox[1]) / 256;
                        if (!inside) continue;
                        drawn += 1;
                        assert.equal(rgba[at + 3], 255, `${z}/${x}/${y} pixel ${column},${row} is empty`);
                        // Two columns: an overview holds every other one.
                        assert.ok(Math.abs(rgba[at] + 0.5 - expected) <= 2, `${z}/${x}/${y} pixel ${column},${row}: column ${rgba[at]}, expected ${expected}`);
                    }
                }
                assert.ok(drawn > 50, `only ${drawn} pixels of ${z}/${x}/${y} compared`);
            }
        });
    });
}

test('projections: the list, UTM by formula, Web Mercator under its old codes', () => {
    assert.ok(isKnownCrs('EPSG:28992') && isKnownCrs('EPSG:25831') && isKnownCrs('EPSG:32733') && isKnownCrs('EPSG:900913'));
    assert.ok(!isKnownCrs('EPSG:32661') && !isKnownCrs('EPSG:99999'));
    assert.ok(isWebMercator('epsg:3857') && !isWebMercator('EPSG:4326'));
});

test('an image is blended between pixels, and not across its edge', async () => {
    const bytes = geotiff({ epsg: 3857, bbox: [0, 0, HALF_WORLD, HALF_WORLD], size: 4, type: 'uint8', rgb: true, value: (column: number) => [column * 60, 0, 200] });
    await withFile(bytes, async (url) => {
        const rgba = (await reprojectTile(await openCog(url), undefined, 0, 0, 0))!;
        const pixel = (column: number, row: number) => [...rgba.subarray((row * 256 + column) * 4, (row * 256 + column) * 4 + 4)];
        assert.deepEqual(pixel(120, 60), [0, 0, 0, 0], 'west of the image');
        assert.deepEqual(pixel(128, 60), [0, 0, 200, 255], 'its first pixel is not mixed with nothing');
        const row = Array.from({ length: 128 }, (_, i) => pixel(128 + i, 60)[0]);
        assert.ok(row.every((v, i) => !i || v >= row[i - 1]) && new Set(row).size > 40, 'steps between the pixels');
    });
});

test('map sheets: side by side they are one layer, on top of each other they are not', () => {
    const sheet = (id: string, xmin: number, ymin: number, href: string | null = `./${id}.tif`) => (
        { id, title: `Sheet ${id}`, bbox: { xmin, ymin, xmax: xmin + 0.1, ymax: ymin + 0.1 }, assets: { data: href && { href } } });
    const rows = [sheet('a', 5, 52), sheet('b', 5.1, 52), sheet('c', 5, 52.1), sheet('none', 5.1, 52.1, null), sheet('odd', 5.1, 52.1, 'file:///etc/x')];
    const mosaic = mosaicOf(rows, 'https://a.org/p/items.parquet', 'data');
    assert.deepEqual(mosaic.sheets.map((s) => s.url), ['a', 'b', 'c'].map((n) => `https://a.org/p/${n}.tif`));
    assert.deepEqual(mosaic.bounds.map((v) => Number(v.toFixed(3))), [5, 52, 5.2, 52.2]);
    assert.equal(mosaic.switchZoom, 9.5, 'the first half zoom at which a sheet is 96 pixels wide');
    assert.deepEqual(sheetsAt(mosaic, 5.15, 52.05).map((s) => s.title), ['Sheet b']);
    assert.throws(() => mosaicOf([2000, 2010, 2020].map((y) => sheet(String(y), 5, 52)), 'https://a.org/i.parquet', 'data'), /on top of each other/);
    assert.throws(() => mosaicOf(rows, 'https://a.org/i.parquet', 'rgb'), /no sheets/);
});

test('a COG compressed with ZSTD has the same pixels', async () => {
    const options = { epsg: 4326, bbox: [-180, -90, 180, 90], size: 64, type: 'uint8', value: (column: number, row: number) => column + row };
    const tiles: (Uint8ClampedArray | Uint8Array | null)[] = [];
    for (const zstd of [false, true]) {
        await withFile(geotiff({ ...options, zstd }), async (url) => { tiles.push(await reprojectTile(await openCog(url), render, 0, 0, 0)); });
    }
    assert.ok(tiles[0]?.some((v) => v > 0));
    assert.deepEqual(tiles[1], tiles[0]);
});
