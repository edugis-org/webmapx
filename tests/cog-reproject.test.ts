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
