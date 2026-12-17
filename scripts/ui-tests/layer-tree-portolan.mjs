// A `portolan` node in the layer tree: a library, or one folder of it, listed from its catalog.
//
// Two made-up libraries served by request interception, so no network is needed:
// - lib.example.test has PolderGIS's flat index. Nothing is read until the tree is used; a
//   search then finds a layer three folders deep without any folder having been opened.
// - plain.example.test has none: folders are read when opened, and a search says that it
//   has not looked in the others.
// Also checked: `deniedLayers` on a node naming a folder; switching a layer on draws its
// tiles; a broken collection turns its switch off again; a mosaic cannot be switched on; a
// permalink restores a layer the configuration offers and refuses one it does not; the
// tree itself can add a layer that the catalog links to on another host.
//
// Leaflet cannot draw PMTiles: there the rows are listed but disabled.
import Pbf from 'pbf';

export const engines = ['maplibre', 'openlayers', 'leaflet'];

const FIXTURE = '/tests/fixtures/layer-tree-portolan.json';
const LIB = 'https://lib.example.test/data/';
const PLAIN = 'https://plain.example.test/';
const ELSEWHERE = 'https://elsewhere.example.test/x/collection.json';
const ADRESSEN = `portolan://${LIB}europe/nl/adressen/collection.json`;

/** A PMTiles archive of one tile (z0) with one point in the middle of the world. */
function pmtiles() {
  const tile = new (Pbf.default ?? Pbf)();
  tile.writeMessage(3, (layer, pbf) => {
    pbf.writeVarintField(15, 2);
    pbf.writeStringField(1, 'punten');
    pbf.writeMessage(2, (_f, feature) => {
      feature.writeVarintField(1, 1);
      feature.writePackedVarint(2, [0, 0]);
      feature.writeVarintField(3, 1);
      feature.writePackedVarint(4, [9, 4096, 4096]); // move to 2048,2048 (zigzag)
    }, null);
    pbf.writeStringField(3, 'naam');
    pbf.writeMessage(4, (_v, value) => value.writeStringField(1, 'Midden'), null);
    pbf.writeVarintField(5, 4096);
  }, null);
  const data = Buffer.from(tile.finish());
  const metadata = Buffer.from(JSON.stringify({ vector_layers: [{ id: 'punten', fields: { naam: 'String' } }] }));
  const directory = new (Pbf.default ?? Pbf)();
  for (const n of [1, 0, 1, data.length, 1]) directory.writeVarint(n); // entries, tile id, run length, length, offset+1
  const root = Buffer.from(directory.finish());
  const header = Buffer.alloc(127);
  header.write('PMTiles', 0, 'latin1');
  header[7] = 3;
  const rootAt = 127, metaAt = rootAt + root.length, dataAt = metaAt + metadata.length;
  [rootAt, root.length, metaAt, metadata.length, dataAt, 0, dataAt, data.length, 1, 1, 1].forEach((n, i) => header.writeBigUInt64LE(BigInt(n), 8 + 8 * i));
  header.set([1, 1, 1, 1, 0, 0], 96); // clustered, no compression twice, MVT, zoom 0-0
  [-1800000000, -850000000, 1800000000, 850000000].forEach((n, i) => header.writeInt32LE(n, 102 + 4 * i));
  return Buffer.concat([header, root, metadata, data]);
}

const link = (rel, href, title, kind) => ({ rel, href, ...(title ? { title } : {}), ...(kind ? { 'pg:kind': kind } : {}) });
const catalog = (title, root, ...links) => ({ type: 'Catalog', id: title, title, links: [link('root', root), ...links] });
const collection = (title) => ({
  type: 'Collection', id: title, title, license: 'CC0-1.0',
  extent: { spatial: { bbox: [[-180, -85, 180, 85]] } },
  'table:row_count': 171543,
  links: [{ rel: 'pmtiles', href: './punten.pmtiles', 'pmtiles:layers': ['punten'] }],
  assets: {
    visual: { href: './punten.pmtiles', type: 'application/vnd.pmtiles', roles: ['visual'] },
    style: { href: './style.json', type: 'application/vnd.mapbox.style+json', roles: ['style', 'default'] },
  },
});
const style = {
  version: 8,
  sources: { data: { type: 'vector', url: 'pmtiles://./punten.pmtiles' } },
  layers: [{ id: 'p', type: 'circle', source: 'data', 'source-layer': 'punten', paint: { 'circle-color': '#c00000', 'circle-radius': 12 } }],
};
const layer = (href, title, path, kind) => ({ href, title, path, format: 'collection', kind });

const DOCS = {
  [`${LIB}catalog.json`]: catalog('Library', './catalog.json', link('child', './europe/catalog.json', 'Europe'), link('pg:index', './index.json')),
  [`${LIB}index.json`]: {
    type: 'pg:index', title: 'Library',
    folders: [{ href: './europe/catalog.json', path: ['Europe'] }, { href: './europe/nl/catalog.json', path: ['Europe', 'Netherlands'] }],
    layers: [
      layer('./europe/nl/adressen/collection.json', 'Adressen', ['Europe', 'Netherlands'], 'vector'),
      layer('./europe/nl/hoogte/collection.json', 'Hoogte', ['Europe', 'Netherlands'], 'mosaic'),
      layer('./europe/nl/kapot/collection.json', 'Kapot', ['Europe', 'Netherlands'], 'vector'),
    ],
  },
  [`${LIB}europe/nl/catalog.json`]: catalog('Netherlands', '../../catalog.json'),
  [`${LIB}europe/nl/adressen/collection.json`]: collection('Adressen'),
  [`${LIB}europe/nl/adressen/style.json`]: style,
  [`${PLAIN}catalog.json`]: catalog('Plain library', './catalog.json', link('child', './water/catalog.json', 'Water'), link('child', ELSEWHERE, 'Elsewhere')),
  [ELSEWHERE]: collection('Elsewhere'),
  [ELSEWHERE.replace('collection', 'style')]: style,
  [`${PLAIN}water/catalog.json`]: catalog('Water', '../catalog.json', link('child', './sloten/collection.json', 'Sloten')),
};

function fail(message) {
  throw new Error(message);
}

export async function run({ page, engine, baseUrl }) {
  const asked = [];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const archive = pmtiles();
  await page.route(/^https:\/\/(lib|plain|elsewhere)\.example\.test\//, (route) => {
    const url = route.request().url();
    asked.push(url.replace(LIB, 'lib:').replace(PLAIN, 'plain:'));
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range, etag', 'access-control-allow-headers': '*' };
    if (/\/(adressen|x)\/punten\.pmtiles$/.test(url)) {
      const [, from, to] = /bytes=(\d+)-(\d+)/.exec(route.request().headers().range ?? '') ?? [null, 0, archive.length - 1];
      const end = Math.min(Number(to), archive.length - 1);
      return route.fulfill({
        status: 206, contentType: 'application/vnd.pmtiles', body: archive.subarray(Number(from), end + 1),
        headers: { ...headers, 'content-range': `bytes ${from}-${end}/${archive.length}` },
      });
    }
    const doc = DOCS[url];
    return doc
      ? route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(doc) })
      : route.fulfill({ status: 404, headers, body: '' });
  });

  const open = async (permalink) => {
    const url = new URL(baseUrl);
    url.searchParams.set('config', FIXTURE);
    if (permalink) url.searchParams.set('s', Buffer.from(JSON.stringify(permalink)).toString('base64'));
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof document.querySelector('webmapx-map')?.getAdapterAsync === 'function');
    await page.evaluate(async () => { await document.querySelector('webmapx-map').getAdapterAsync(); });
    await page.getByRole('button', { name: /catalog/i }).first().click();
  };
  const tree = page.locator('webmapx-layer-tree');
  const search = tree.locator('sl-input input');
  const row = (id) => tree.locator(`sl-switch[data-layer-id="${id}"]`);
  const onMap = (id) => page.evaluate(async (layerId) => (await document.querySelector('webmapx-map').getAdapterAsync()).hasLayer(layerId), id);
  const until = async (check, what, ms = 15_000) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      if (await check()) return;
      await page.waitForTimeout(100);
    }
    fail(what);
  };
  const isOn = (id) => row(id).first().evaluate((el) => el.checked);

  await open();
  await search.waitFor({ timeout: 15_000 });
  if (asked.length) fail(`read before the tree was used: ${asked.join(', ')}`);

  // Searching a library that nobody opened: from its index, not folder by folder.
  await search.fill('adres');
  await row(ADRESSEN).first().waitFor({ timeout: 15_000 });
  await until(async () => (await row(ADRESSEN).count()) === 2, 'the search did not draw both results');
  const rows = await tree.locator('sl-switch').evaluateAll((els) => els.map((el) => el.querySelector('.layer-name').textContent));
  // Once in the whole library, once in the node that names only its Dutch folder.
  if (rows.join() !== 'Adressen,Adressen') fail(`search for "adres" listed: ${rows.join()}`);
  if (asked.some((u) => u === 'lib:europe/catalog.json')) fail('walked the folders although there is an index');
  await until(async () => (await tree.locator('.search-note').count()) === 1, 'no note about the folders of the library without an index');

  if (engine === 'leaflet') {
    if (!(await row(ADRESSEN).first().evaluate((el) => el.disabled))) fail('Leaflet offers a layer of vector tiles');
    return;
  }

  await row(ADRESSEN).first().click();
  await until(() => onMap(ADRESSEN), 'the layer never reached the map');
  const names = async () => page.evaluate(async (id) => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    return { label: adapter.store.getState().mapLayers[id]?.label, n: (await adapter.queryLayerFeatures(id))?.features?.length ?? 0 };
  }, ADRESSEN);
  await page.evaluate(async () => (await document.querySelector('webmapx-map').getAdapterAsync()).setViewport([0, 0], 1, { animate: false }));
  await until(async () => (await names()).n > 0, 'the layer is on the map but its tiles do not draw');
  if ((await names()).label !== 'Adressen') fail(`labelled "${(await names()).label}"`);
  if (!(await row(ADRESSEN).last().evaluate((el) => el.checked))) fail('the same layer under the other node is not shown as on');

  // The legend's info dialog: the publisher's total, and open without first reading every
  // feature in view (which held it back on a layer of large polygons).
  const info = await page.evaluate(async (id) => {
    const find = (root, tag) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.tagName === tag) return el;
        const inner = el.shadowRoot && find(el.shadowRoot, tag);
        if (inner) return inner;
      }
      return null;
    };
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const read = adapter.queryLayerFeatures.bind(adapter);
    let reads = 0;
    adapter.queryLayerFeatures = (...args) => { reads += 1; return read(...args); };
    const legend = find(document, 'WEBMAPX-LAYER-OVERVIEW');
    const dialog = find(legend.shadowRoot, 'WEBMAPX-LAYER-INFO-DIALOG');
    const show = async (layerId) => {
      legend.handleShowLayerInfo(layerId, 'x');
      await dialog.updateComplete;
      const result = { open: dialog.shadowRoot.querySelector('sl-dialog').open, reads, text: dialog.shadowRoot.querySelector('.feature-summary')?.textContent };
      return result;
    };
    const known = await show(id);
    const sl = dialog.shadowRoot.querySelector('sl-dialog');
    const hidden = new Promise((resolve) => sl.addEventListener('sl-after-hide', resolve, { once: true }));
    dialog.close();
    await hidden;
    const layers = adapter.store.getState().mapLayers;
    const { featureCount, ...without } = layers[id];
    adapter.store.dispatch({ mapLayers: { ...layers, [id]: without } }, 'UI');
    const unknown = await show(id);
    await new Promise((resolve) => setTimeout(resolve, 800)); // past the opening animation
    unknown.reads = reads;
    dialog.shadowRoot.querySelector('.count-in-view')?.click();
    const inView = () => dialog.shadowRoot.querySelector('.in-view')?.textContent ?? '';
    const deadline = Date.now() + 5000;
    while (!/\d/.test(inView()) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
    const counted = inView();
    dialog.close();
    await new Promise((resolve) => setTimeout(resolve, 500));
    adapter.queryLayerFeatures = read;
    return { known, unknown, counted };
  }, ADRESSEN);
  if (!info.known.open || info.known.reads || !/171\D?543 features in total/.test(info.known.text ?? '')) fail(`info dialog of a counted layer: ${JSON.stringify(info.known)}`);
  if (!info.unknown.open || info.unknown.reads) fail(`the info dialog counted without being asked: ${JSON.stringify(info.unknown)}`);
  if (!/1 feature in view/.test(info.counted)) fail(`"Count features in view" answered: ${info.counted}`);

  await row(ADRESSEN).first().click();
  await until(async () => !(await onMap(ADRESSEN)), 'switching off left the layer on the map');

  // A collection that is gone, and a mosaic of map sheets.
  await search.fill('kapot');
  const broken = ADRESSEN.replace('adressen', 'kapot');
  await row(broken).first().click();
  await until(async () => !(await isOn(broken)), 'a layer that could not be read stays switched on');
  await search.fill('hoogte');
  const raster = row(ADRESSEN.replace('adressen', 'hoogte'));
  await raster.first().waitFor();
  if ((await raster.count()) !== 1) fail('deniedLayers did not keep the raster out of the second node');
  if (!(await raster.first().evaluate((el) => el.disabled && el.textContent.includes('not supported yet')))) fail('the mosaic can be switched on');

  // Opening folders by hand draws their rows, which are left out of the page until then.
  await search.fill('');
  const item = (name) => tree.locator('sl-tree-item.group-item > span', { hasText: new RegExp(`^${name}$`) }).first();
  // One row: the first level of the node that names the Dutch folder itself.
  await until(async () => (await row(ADRESSEN).count()) === 1, 'rows of folders that were never opened are in the page');
  for (const name of ['Library', 'Europe', 'Netherlands']) await item(name).click();
  await row(ADRESSEN).first().waitFor({ state: 'visible', timeout: 15_000 });
  await item('Library').click();

  // Without an index: folder by folder, as they are opened.
  await item('Plain library').click();
  await item('Water').waitFor();
  if (asked.includes('plain:water/catalog.json')) fail('a folder was read before it was opened');
  await item('Water').click();
  await row(`portolan://${PLAIN}water/sloten/collection.json`).waitFor({ timeout: 15_000 });

  // A catalog may link to another host, as a registry of catalogs does: the tree can switch
  // that layer on, though a permalink (below) cannot.
  const stranger = `portolan://${ELSEWHERE}`;
  await row(stranger).click();
  await until(() => onMap(stranger), 'a layer of a linked catalog on another host never reached the map');
  if (!(await isOn(stranger))) fail('that layer is not shown as on');
  await row(stranger).click();
  await until(async () => !(await onMap(stranger)), 'switching off left the linked layer on the map');

  // A permalink names the collection: restored without opening the tree, but only from a
  // library in the configuration.
  const view = await page.evaluate(async () => {
    const { center, zoom } = (await document.querySelector('webmapx-map').getAdapterAsync()).getViewportState();
    return [...center, zoom, 0, 0];
  });
  await open({ v: view, l: [ADRESSEN, stranger] });
  await until(() => onMap(ADRESSEN), 'the permalink did not restore the layer');
  if (await onMap(stranger)) fail('a permalink put a layer on the map that the configuration does not offer');
  await search.fill('adressen');
  await row(ADRESSEN).first().waitFor();
  await until(() => isOn(ADRESSEN), 'the restored layer is not switched on in the tree');

  if (pageErrors.length) fail(`page errors: ${pageErrors.join(' | ')}`);
}
