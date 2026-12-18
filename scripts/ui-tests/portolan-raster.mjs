// Rasters of a Portolan library: switched on in the layer tree and drawn from their COG.
//
// A made-up library served by request interception, with GeoTIFFs written by the test:
// - classes in `pg:renders`: every class in its own colour, nodata and a value in no class
//   transparent, the publisher's titles in the legend and in the info tool;
// - measured values with a scale in the file and a released `renders` ramp: a colour bar;
// - the same classes in EPSG:4326, reprojected;
// - an elevation model (`pg:look`), shaded; one in EPSG:4326 is refused, and the tree says why
//   under the layer's name, instead of a switch that springs back;
// - a collection the server is slow to give: the spinner runs before the map has the layer.
import { geotiff } from './lib/geotiff.mjs';

export const engines = ['maplibre', 'openlayers'];

const FIXTURE = '/tests/fixtures/layer-tree-portolan.json';
const LIB = 'https://lib.example.test/data/';
const HALF = 10_000_000;
const idOf = (name) => `portolan://${LIB}${name}/collection.json`;

function fail(message) {
  throw new Error(message);
}

/** Four quarters: 1 and 2 above, nodata 0 and the unlisted 9 below. */
const quarters = (column, row, n) => (row < n / 2 ? (column < n / 2 ? 1 : 2) : (column < n / 2 ? 0 : 9));
const mercator = { epsg: 3857, bbox: [-HALF, -HALF, HALF, HALF] };
const FILES = {
  'klassen/d.tif': geotiff({ ...mercator, size: 64, type: 'uint8', nodata: 0, value: quarters }),
  'graden/d.tif': geotiff({ epsg: 4326, bbox: [-80, -60, 80, 60], size: 64, type: 'uint8', nodata: 0, value: quarters }),
  // Compressed the way GDAL compresses large measured rasters, which geotiff.js cannot read by itself.
  'bundel/grond/d.tif': geotiff({ epsg: 4326, bbox: [-80, -60, 80, 60], size: 64, type: 'uint8', nodata: 0, value: quarters, zstd: true }),
  'waarden/d.tif': geotiff({ ...mercator, size: 64, type: 'float32', value: (column, _row, n) => (column < n / 2 ? 0 : 100) }),
  'hoogte-graden/d.tif': geotiff({ epsg: 4326, bbox: [-80, -60, 80, 60], size: 64, type: 'float32', value: (column) => column }),
  'hoogte/d.tif': geotiff({ ...mercator, size: 64, type: 'float32', value: (column, row) => ((column + row) % 8) * 200000 }),
};

const raster = (title, crs, extra) => ({
  type: 'Collection', id: title, title, license: 'CC0-1.0', extent: { spatial: { bbox: [[-89, -66, 89, 66]] } }, links: [],
  assets: { data: { href: './d.tif', type: 'image/tiff; application=geotiff; profile=cloud-optimized', roles: ['data'], ...(crs ? { 'proj:code': crs } : {}) } },
  ...extra,
});
const classes = {
  'pg:renders': {
    grond: {
      assets: ['data'], title: 'Grondgebruik', default: true,
      colormap: { type: 'match', stops: [{ value: 1, color: '#C00000', title: 'Bebouwd' }, { value: 2, color: '#0000C0', title: 'Water' }] },
    },
  },
};
const child = (name, title) => ({ rel: 'child', href: `./${name}/collection.json`, title, 'pg:kind': 'raster' });
const COG = 'image/tiff; application=geotiff; profile=cloud-optimized';
const DOCS = {
  'catalog.json': {
    type: 'Catalog', id: 'lib', title: 'Library',
    links: [child('klassen', 'Klassen'), child('graden', 'Graden'), child('waarden', 'Waarden'), child('hoogte', 'Hoogte'), child('hoogte-graden', 'Hoogte in graden'), child('weg', 'Weg'),
      // Not said what they are: that is read when the folder is opened.
      { rel: 'child', href: './bundel/collection.json', title: 'Bundel' }, { rel: 'child', href: './kubus/collection.json', title: 'Kubus' }],
  },
  'klassen/collection.json': raster('Klassen', 'EPSG:3857', classes),
  // A collection without a map of its own: its items are the maps.
  'bundel/collection.json': {
    type: 'Collection', id: 'bundel', title: 'Bundel', license: 'CC0-1.0', providers: [{ name: 'Maker', roles: ['producer'] }], assets: {},
    links: [{ rel: 'item', href: './grond/grond.json', title: 'Grond per item' }, { rel: 'item', href: './anders/anders.json', title: 'Ander item' }],
  },
  'bundel/grond/grond.json': {
    type: 'Feature', id: 'grond', bbox: [-80, -60, 80, 60], properties: { title: 'Grond per item' }, links: [{ rel: 'collection', href: '../collection.json' }],
    assets: {
      ruw: { href: './weg.tif', type: COG, roles: ['data'], 'proj:code': 'EPSG:4326' },
      klassen: { href: './d.tif', type: COG, roles: ['data'], 'proj:code': 'EPSG:4326' },
    },
    renders: { grond: { assets: ['klassen'], title: 'Grond', colormap: { 1: '#C00000', 2: '#0000C0' } } },
  },
  'kubus/collection.json': {
    type: 'Collection', id: 'kubus', title: 'Kubus', links: [], assets: { data: { href: './k.zarr', type: 'application/vnd.zarr; version=3', roles: ['data'] } },
  },
  // Its CRS is not declared: it has to come from the file.
  'graden/collection.json': raster('Graden', undefined, classes),
  'waarden/collection.json': raster('Waarden', 'EPSG:3857', { renders: { d: { assets: ['data'], colormap_name: 'rdylgn', rescale: [[0, 100]] } } }),
  'hoogte-graden/collection.json': raster('Hoogte in graden', undefined, { 'pg:look': 'hillshade' }),
  'hoogte/collection.json': raster('Hoogte', 'EPSG:3857', { 'pg:look': 'hillshade' }),
};

export async function run({ page, baseUrl }) {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  /** Documents the server keeps back, by path, until their promise is fulfilled. */
  const held = new Map();
  await page.route(/^https:\/\/lib\.example\.test\//, async (route) => {
    const path = route.request().url().replace(LIB, '');
    await held.get(path);
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'access-control-allow-headers': '*' };
    const file = FILES[path];
    if (file) {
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
  await until(() => page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const { center, zoom } = adapter.getViewportState();
    if (Math.abs(center[0]) < 0.01 && Math.abs(center[1]) < 0.01 && Math.abs(zoom - 2) < 0.01) return true;
    adapter.setViewport([0, 0], 2, { animate: false });
    return false;
  }), 'the map does not go to the test view');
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
  const D = 45;
  const CORNERS = [[-D, -D], [D, -D], [-D, D], [D, D]];
  const empty = await pixel(D, D);
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
  const shows = (...expected) => async () => {
    const seen = [];
    for (const [dx, dy] of CORNERS) seen.push(await pixel(dx, dy));
    return seen.every((c, i) => close(c, expected[i])) || seen;
  };
  const legend = () => page.locator('webmapx-layer-legend').evaluateAll((els) => els.map((el) => el.shadowRoot?.textContent.replace(/\s+/g, ' ').trim()).join(' | '));
  const note = (name) => row(name).evaluate((el) => el.querySelector('.layer-qualifier')?.textContent ?? '');
  const off = async (name) => {
    await row(name).click();
    await until(async () => !(await onMap(name)), `${name} stays on the map`);
  };

  /** What the info tool says about a spot. Set to work without its panel, which would cover the legend. */
  const asks = async (name, [dx, dy], expected) => {
    const said = await page.evaluate(async ([x, y]) => {
      const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
      const tool = document.querySelector('webmapx-info-tool');
      const { width, height } = document.querySelector('webmapx-map').getBoundingClientRect();
      tool.active = true;
      // 512-px world tiles; near the equator a pixel is as many degrees of latitude as of longitude.
      const degrees = 360 / (512 * 2 ** adapter.getViewportState().zoom);
      await tool.handleClick({ pixel: [width / 2 + x, height / 2 + y], coords: [x * degrees, -y * degrees] });
      await tool.updateComplete;
      const text = tool.shadowRoot.querySelector('.info-container').textContent.replace(/\s+/g, ' ').trim();
      tool.unpin();
      tool.active = false;
      return text;
    }, [dx, dy]);
    if (!expected.test(said)) fail(`the info tool says "${said}" about ${name} at ${dx},${dy}`);
  };

  await page.waitForFunction(() => typeof document.querySelector('webmapx-info-tool')?.handleClick === 'function');
  await tree.locator('sl-input input').fill('a');
  await tree.locator('sl-input input').fill('');
  await tree.locator('sl-tree-item.group-item > span').first().click();
  await row('klassen').waitFor({ state: 'visible', timeout: 15_000 });

  const RED = [192, 0, 0];
  const BLUE = [0, 0, 192];
  const spins = () => page.evaluate(() => !!document.querySelector('webmapx-spinner')?.shadowRoot?.querySelector('.spinner-container.visible'));
  const still = async () => !(await spins());
  /** Switches a layer on while its collection is kept back, and gives a way to let it through. */
  const switchOnSlowly = async (name) => {
    await until(still, 'the spinner does not stop on an idle map');
    let release;
    held.set(`${name}/collection.json`, new Promise((resolve) => { release = resolve; }));
    await row(name).click();
    await until(spins, `the spinner does not run while the collection of ${name} is read`);
    if (await onMap(name)) fail(`${name} is on the map before its collection was read`);
    held.delete(`${name}/collection.json`);
    return release;
  };

  (await switchOnSlowly('klassen'))();
  await until(() => onMap('klassen'), 'the raster never reached the map');
  await until(shows(RED, BLUE, empty, empty), 'the classes are not in their published colours');
  await until(async () => /Bebouwd.*Water/.test(await legend()) || legend(), 'the legend does not name the classes');
  await until(still, 'the spinner keeps running after the raster is drawn');
  await asks('klassen', [-D, -D], /class Bebouwd value 1$/);
  await asks('klassen', [D, D], /value 9$/);
  await asks('klassen', [-D, D], /Nothing here/);
  await off('klassen');

  await row('waarden').click();
  await until(shows([165, 0, 38], [0, 104, 55], [165, 0, 38], [0, 104, 55]), 'the ramp is not between its published ends');
  await until(async () => /0.*100/.test(await legend()) || legend(), 'the legend has no colour bar');
  await asks('waarden', [D, D], /value 100$/);
  await off('waarden');

  await row('graden').click();
  await until(shows(RED, BLUE, empty, empty), 'a raster in EPSG:4326 is not drawn');
  await asks('graden', [D, -D], /class Water value 2$/);
  await off('graden');

  // Rows that were read when the folder opened: one says why it cannot be drawn, one became a folder.
  await until(async () => /Zarr is not supported/.test(await note('kubus')) || note('kubus'), 'the tree does not say beforehand that Zarr cannot be drawn');
  if (!(await row('kubus').evaluate((el) => el.disabled))) fail('a Zarr can be switched on');
  if (await row('bundel').count()) fail('a collection of separate maps still has a switch of its own');
  await tree.locator('sl-tree-item.group-item > span', { hasText: /^Bundel$/ }).click();
  const item = `portolan://${LIB}bundel/grond/grond.json`;
  const itemRow = tree.locator(`sl-switch[data-layer-id="${item}"]`);
  await itemRow.waitFor({ state: 'visible', timeout: 10_000 });
  await itemRow.click();
  await until(shows(RED, BLUE, empty, empty), 'an item of a collection is not drawn in its own colours');
  await asks('an item', [-D, -D], /value 1$/);
  await until(async () => /1 2/.test(await legend()) || legend(), 'the legend does not list the classes of the item');
  await itemRow.click();
  await until(shows(empty, empty, empty, empty), 'the item stays on the map');

  await row('hoogte-graden').click();
  await until(async () => /EPSG:4326/.test(await note('hoogte-graden')) || note('hoogte-graden'), 'the tree does not say why the raster cannot be drawn');
  if (await row('hoogte-graden').evaluate((el) => el.checked)) fail('a raster that cannot be drawn is shown as on');
  if (await onMap('hoogte-graden')) fail('a raster that cannot be drawn is on the map');

  // A collection that is gone: the reason, which goes away when the layer is tried again.
  (await switchOnSlowly('weg'))();
  await until(async () => /HTTP 404/.test(await note('weg')) || note('weg'), 'the tree does not say that the layer could not be read');
  await until(still, 'the spinner keeps running after a layer could not be read');
  DOCS['weg/collection.json'] = raster('Weg', 'EPSG:3857', classes);
  FILES['weg/d.tif'] = FILES['klassen/d.tif'];
  try {
    await row('weg').click();
    await until(() => onMap('weg'), 'a second try does not put the layer on the map');
    if (await note('weg')) fail(`the reason stays after the layer was added: ${await note('weg')}`);
    await off('weg');
  } finally {
    delete DOCS['weg/collection.json'];
    delete FILES['weg/d.tif'];
  }

  await row('hoogte').click();
  await until(() => onMap('hoogte'), 'the elevation model never reached the map');
  await until(async () => !close(await pixel(D, D), empty) || !close(await pixel(D + 9, D), empty), 'the elevation model is not shaded');

  if (pageErrors.length) fail(`page errors: ${pageErrors.join(' | ')}`);
}
