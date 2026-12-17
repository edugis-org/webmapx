/** Trial (ADR 0001, rasters in other projections): reprojected COG tiles against gdalwarp. `node scripts/run-ts.mjs scripts/bench-cog-reproject.ts` */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fromArrayBuffer } from 'geotiff';
import { openCog, levelFor } from '../src/map/cog/cog-file';
import { reprojectTile } from '../src/map/cog/reproject-tile';
import { rampBetween, valueColorer } from '../src/utils/raster-colormap';

const FILES = [
    { name: 'WRI 4326 uint8 8-band', url: 'https://data.source.coop/epoch/global-forest-loss-drivers/v1_3/drivers_forest_loss_1km_2001_2025_v1_3.tif', at: [-55, -8], zooms: [2, 5, 8], max: 255 },
    { name: 'FWI 4326 float32', url: 'https://data.source.coop/portolan-mirrors/wb-fwi/fwi-rp2/csiro_wf_max_fwi_rp2.tif', at: [24, 50], zooms: [2, 5, 8], max: 100 },
    { name: 'ICGC 25831 float32 1 m', url: 'https://storage.googleapis.com/carto-open-catalogs/catalunya-icgc/main/elevacions/met-lidar-catalunya-1m-2021-2023/model-elevacions-terreny-lidar-catalunya-1m-2021-2023.tif', at: [1.8, 41.8], zooms: [8, 12, 16], max: 3000 },
    { name: 'NYC 2263 uint8 feet', url: 'https://data.source.coop/betanyc/nyc-land-cover-2017/land-cover-2017/nyc-land-cover-2017.tif', at: [-73.95, 40.7], zooms: [10, 14, 18], max: 10 },
];
const HALF = 20037508.342789244;
let bytes = 0;
let requests = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
    const response = await realFetch(...args);
    requests += 1;
    bytes += Number(response.headers.get('content-length') ?? 0);
    return response;
};
const dir = mkdtempSync(join(tmpdir(), 'cog-'));
const ms = (t: number) => (performance.now() - t).toFixed(0).padStart(5);
for (const f of FILES) {
    const start = performance.now();
    const file = await openCog(f.url);
    console.log(`\n${f.name}: ${file.crs}, ${file.levels[0].width}x${file.levels[0].height}, ${file.levels.length} levels, header ${ms(start)} ms, ${(bytes / 1024).toFixed(0)} kB in ${requests} requests, nodata ${file.nodata}`);
    const render = { ...rampBetween('gray', 0, f.max)!, stored: true };
    const color = valueColorer(render);
    for (const z of f.zooms) {
        const n = 2 ** z;
        const x0 = Math.floor(((f.at[0] + 180) / 360) * n);
        const lat = (f.at[1] * Math.PI) / 180;
        const y0 = Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n);
        [bytes, requests] = [0, 0];
        const first = performance.now();
        // A screen's worth, asked together as a map does.
        const tiles = await Promise.all([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => reprojectTile(file, render, z, x0 + dx, y0 + dy))));
        const cold = ms(first);
        const network = `${(bytes / 1024).toFixed(0)} kB in ${requests} requests`;
        const again = performance.now();
        const tile = await reprojectTile(file, render, z, x0, y0);
        const warm = ms(again);
        const exact = await reprojectTile(file, render, z, x0, y0, 256, 256);
        const span = (2 * HALF) / n;
        const west = -HALF + x0 * span;
        const north = HALF - y0 * span;
        let verdict = 'no data';
        if (tile && exact) {
            const out = join(dir, 'w.tif');
            rmSync(out, { force: true });
            const resolution = file.crs === 'EPSG:4326' ? 360 / n / 256 : (span / 256) * Math.cos(lat) / (file.crs === 'EPSG:2263' ? 0.3048006 : 1);
            const level = file.levels.indexOf(levelFor(file, resolution));
            execFileSync('gdalwarp', ['-q', '-r', 'near', '-et', '0', '-b', '1', '-t_srs', 'EPSG:3857', '-te', ...[west, north - span, west + span, north].map(String), '-ts', '256', '256',
                '-ovr', level === 0 ? 'NONE' : String(level - 1), `/vsicurl/${f.url}`, out], { stdio: ['ignore', 'inherit', 'ignore'] });
            const b = readFileSync(out);
            const image = await (await fromArrayBuffer(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer)).getImage();
            const [values] = await image.readRasters() as unknown as ArrayLike<number>[];
            let same = 0;
            let grid = 0;
            for (let i = 0; i < 65536; i++) {
                const c = values[i] === file.nodata ? [0, 0, 0, 0] : color(values[i]);
                if (Math.abs(c[0] - tile[i * 4]) <= 1 && (c[3] > 0) === (tile[i * 4 + 3] > 0)) same += 1;
                if (tile[i * 4] === exact[i * 4] && tile[i * 4 + 3] === exact[i * 4 + 3]) grid += 1;
            }
            verdict = `same as gdalwarp ${(same / 655.36).toFixed(2)}%, as exact projection ${(grid / 655.36).toFixed(2)}% (level ${level})`;
        }
        console.log(`  z${String(z).padStart(2)}: 9 tiles ${cold} ms, ${network}; one tile again ${warm} ms; ${verdict}`);
    }
    [bytes, requests] = [0, 0];
}
rmSync(dir, { recursive: true });
process.exit(0);
