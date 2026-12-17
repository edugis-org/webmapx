// Map sheets of a Portolan library as one layer: one GeoTIFF per item, listed in a GeoParquet.
//
// Four made-up sheets of 5 km in RD, each in its own colour, served by request interception:
// - photos the way other publishers have them (the list is the data): zoomed out the outlines and
//   no sheet is opened, zoomed in every sheet at its own place, and the legend says to zoom in;
// - the info tool names the sheet;
// - a mosaic the way PolderGIS publishes it: an overview below the sheets.
import { readFile } from 'node:fs/promises';
import { geotiff } from './lib/geotiff.mjs';

export const engines = ['maplibre', 'openlayers'];

const FIXTURE = '/tests/fixtures/layer-tree-portolan.json';
const LIB = 'https://lib.example.test/data/';
const idOf = (name) => `portolan://${LIB}${name}/collection.json`;
const CENTRE = [5.0954, 52.0829];

function fail(message) {
  throw new Error(message);
}

const COLORS = { nw: [200, 30, 30], no: [30, 160, 30], zw: [30, 30, 200], zo: [200, 180, 30] };
const CORNERS = { nw: [130000, 455000], no: [135000, 455000], zw: [130000, 450000], zo: [135000, 450000] };
const VIOLET = [150, 0, 150];
const COG = { type: 'image/tiff; application=geotiff; profile=cloud-optimized', roles: ['data'] };
const RGB = ['red', 'green', 'blue'].map((name) => ({ name, data_type: 'uint8' }));
const LIST = { href: './items.parquet', type: 'application/vnd.apache.parquet' };
const collection = (title, extra) => ({
  type: 'Collection', id: title, title, license: 'CC0-1.0', extent: { spatial: { bbox: [[5.02, 52.03, 5.17, 52.13]] } }, links: [], ...extra,
});
const DOCS = {
  'catalog.json': {
    type: 'Catalog', id: 'lib', title: 'Library',
    links: [{ rel: 'child', href: './fotos/collection.json', title: 'Fotos' }, { rel: 'child', href: './scans/collection.json', title: 'Scans', 'pg:kind': 'mosaic' }],
  },
  'fotos/collection.json': collection('Fotos', {
    'table:row_count': 4, 'table:primary_geometry': 'geometry',
    item_assets: { data: { ...COG, bands: RGB } }, assets: { items: { ...LIST, roles: ['data', 'collection-mirror'] } },
  }),
  'scans/collection.json': collection('Scans', {
    'pg:kind': 'mosaic',
    assets: { 'item-mirror': { ...LIST, roles: ['collection-mirror'] }, overview: { ...COG, href: './o.tif', roles: ['visual', 'overview'], 'proj:code': 'EPSG:3857' } },
  }),
};

export async function run({ page, baseUrl }) {
  const FILES = {};
  const list = await readFile(new URL('../../tests/fixtures/mosaic-items.parquet', import.meta.url));
  for (const name of ['fotos', 'scans']) {
    FILES[`${name}/items.parquet`] = list;
    for (const [sheet, [x, y]] of Object.entries(CORNERS)) {
      FILES[`${name}/${sheet}.tif`] = geotiff({ epsg: 28992, bbox: [x, y, x + 5000, y + 5000], size: 256, type: 'uint8', rgb: true, value: () => COLORS[sheet] });
    }
  }
  FILES['scans/o.tif'] = geotiff({ epsg: 3857, bbox: [547220, 6795130, 587220, 6835130], size: 256, type: 'uint8', rgb: true, value: () => VIOLET });
  const opened = [];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route(/^https:\/\/lib\.example\.test\//, (route) => {
    const path = route.request().url().replace(LIB, '');
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'access-control-allow-headers': '*' };
    const file = FILES[path];
    if (file) {
      opened.push(path);
      const [, from, to] = /bytes=(\d+)-(\d+)/.exec(route.request().headers().range ?? '') ?? [null, 0, file.length - 1];
      const end = Math.min(Number(to), file.length - 1);
      return route.fulfill({
        status: 206, contentType: 'image/tiff', body: file.subarray(Number(from), end + 1),
        headers: { ...headers, 'content-range': `bytes ${from}-${end}/${file.length}` },
      });
    }
    const doc = DOCS[path];
    return route.fulfill({ status: doc ? 200 : 404, contentType: 'application/json', headers, body: doc ? JSON.stringify(doc) : '' });
  });

  const url = new URL(baseUrl);
  url.searchParams.set('config', FIXTURE);
  await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof document.querySelector('webmapx-map')?.getAdapterAsync === 'function');
  await page.getByRole('button', { name: /catalog/i }).first().click();

  const tree = page.locator('webmapx-layer-tree');
  const row = (name) => tree.locator(`sl-switch[data-layer-id="${idOf(name)}"]`).first();
  const onMap = (name) => page.evaluate(async (id) => (await document.querySelector('webmapx-map').getAdapterAsync()).hasLayer(id), idOf(name));
  const until = async (check, what, ms = 20_000) => {
    const deadline = Date.now() + ms;
    let last;
    while (Date.now() < deadline) {
      last = await check();
      if (last === true) return;
      await page.waitForTimeout(150);
    }
    fail(`${what}${last ? `: ${JSON.stringify(last)}` : ''}`);
  };
  // Set until it holds: the configuration's own view may still be on its way.
  const view = (wanted) => until(() => page.evaluate(async ([wanted, at]) => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const { center, zoom } = adapter.getViewportState();
    if (Math.abs(center[0] - at[0]) < 0.001 && Math.abs(center[1] - at[1]) < 0.001 && Math.abs(zoom - wanted) < 0.01) return true;
    adapter.setViewport(at, wanted, { animate: false });
    return false;
  }, [wanted, CENTRE]), 'the map does not go to the test view');
  await view(8);
  const box = await page.locator('webmapx-map').first().boundingBox();
  /** The colour of the map at an offset from its centre. */
  const pixel = async (dx, dy) => {
    const clip = { x: Math.round(box.x + box.width / 2 + dx), y: Math.round(box.y + box.height / 2 + dy), width: 1, height: 1 };
    const png = (await page.screenshot({ clip })).toString('base64');
    return page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(1, 1).getContext('2d');
      context.drawImage(bitmap, 0, 0);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, png);
  };
  const D = 50;
  const SPOTS = { nw: [-D, -D], no: [D, -D], zw: [-D, D], zo: [D, D] };
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 4);
  const sheetsShown = async () => {
    const seen = {};
    for (const [name, spot] of Object.entries(SPOTS)) seen[name] = await pixel(...spot);
    return Object.entries(seen).every(([name, c]) => close(c, COLORS[name])) || seen;
  };
  const legend = () => page.locator('webmapx-layer-legend').evaluateAll((els) => els.map((el) => el.shadowRoot?.textContent.replace(/\s+/g, ' ').trim()).join(' | '));

  await page.waitForFunction(() => typeof document.querySelector('webmapx-info-tool')?.handleClick === 'function');
  await tree.locator('sl-input input').fill('a');
  await tree.locator('sl-input input').fill('');
  await tree.locator('sl-tree-item.group-item > span').first().click();
  await row('fotos').waitFor({ state: 'visible', timeout: 15_000 });

  const bare = await pixel(3, 3);
  await row('fotos').click();
  await until(() => onMap('fotos'), 'the map sheets never reached the map');
  await until(async () => !close(await pixel(3, 3), bare), 'zoomed out the outlines are not drawn');
  await until(async () => /zoom in to see the images/.test(await legend()) || legend(), 'the legend does not say that the images come when zooming in');
  // One of them tells their projection and resolution.
  if (new Set(opened.filter((path) => path.endsWith('.tif'))).size > 1) fail(`zoomed out the sheets are opened: ${opened}`);

  await view(11);
  await until(sheetsShown, 'the sheets are not at their own place');
  const said = await page.evaluate(async (centre) => {
    const tool = document.querySelector('webmapx-info-tool');
    tool.active = true;
    await tool.handleClick({ pixel: [10, 10], coords: [centre[0] + 0.02, centre[1] + 0.02] });
    await tool.updateComplete;
    const text = tool.shadowRoot.querySelector('.info-container').textContent.replace(/\s+/g, ' ').trim();
    tool.unpin();
    tool.active = false;
    return text;
  }, CENTRE);
  if (!/sheet Blad NO band 1 30 band 2 160 band 3 30/.test(said)) fail(`the info tool says "${said}"`);
  await row('fotos').click();
  await until(async () => !(await onMap('fotos')), 'the sheets stay on the map');

  await view(8);
  await row('scans').click();
  await until(async () => close(await pixel(3, 3), VIOLET) || pixel(3, 3), 'zoomed out the overview is not drawn');
  await view(11);
  await until(sheetsShown, 'the sheets are not drawn over the overview');

  if (pageErrors.length) fail(`page errors: ${pageErrors.join(' | ')}`);
}
