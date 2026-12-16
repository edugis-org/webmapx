import test from 'node:test';
import assert from 'node:assert/strict';

import { nodeOffers, portolanFilter, readPortolanTree, type PortolanEntry, type PortolanLoad } from '../src/utils/portolan-catalog';
import { validateConfig } from '../src/config/validator';

// A library of three folders: europe/nl (two layers), europe/be (one), and an empty one.
const L = 'https://lib.example.test/data/';
const link = (rel: string, href: string, title?: string, extra = {}) => ({ rel, href, ...(title ? { title } : {}), ...extra });
const catalog = (title: string, up: string | null, ...links: unknown[]) => ({
  type: 'Catalog', id: title.toLowerCase(), title,
  links: [link('root', `${up ?? './'}catalog.json`), ...links],
});
const layers = [
  { href: './europe/nl/adressen/collection.json', title: 'Adressen', path: ['Europe', 'Netherlands'], format: 'collection', kind: 'vector' },
  { href: './europe/nl/hoogte/collection.json', title: 'Hoogte', path: ['Europe', 'Netherlands'], format: 'collection', kind: 'raster' },
  { href: './europe/be/adressen/collection.json', title: 'Adressen BE', path: ['Europe', 'Belgium'], format: 'collection', kind: 'vector' },
  { href: './wereld/collection.json', title: 'Wereld', path: [], format: 'collection', kind: 'vector' },
  { href: './services/osm/collection.json', title: 'OSM tiles', path: [], format: 'collection', kind: 'service' },
];
const folders = [
  { href: './leeg/catalog.json', path: ['Leeg'] },
  { href: './europe/catalog.json', path: ['Europe'] },
  { href: './europe/nl/catalog.json', path: ['Europe', 'Netherlands'] },
  { href: './europe/be/catalog.json', path: ['Europe', 'Belgium'] },
];
function library(withIndex: boolean): Record<string, unknown> {
  return {
    [`${L}catalog.json`]: catalog('Library', null,
      link('child', './wereld/collection.json', 'Wereld', { 'pg:kind': 'vector' }),
      link('child', './leeg/catalog.json', 'Leeg'),
      link('child', './europe/catalog.json', 'Europe'),
      ...(withIndex ? [link('pg:index', './index.json')] : [])),
    [`${L}leeg/catalog.json`]: catalog('Leeg', '../'),
    [`${L}europe/catalog.json`]: catalog('Europe', '../', link('child', './nl/catalog.json', 'Netherlands'), link('child', './be/catalog.json', 'Belgium')),
    [`${L}europe/nl/catalog.json`]: catalog('Netherlands', '../../',
      link('child', './adressen/collection.json', 'Adressen', { 'pg:kind': 'vector' }),
      link('child', './hoogte/collection.json', 'Hoogte', { 'pg:kind': 'raster' })),
    [`${L}europe/be/catalog.json`]: catalog('Belgium', '../../', link('child', './adressen/collection.json', 'Adressen BE', { 'pg:kind': 'vector' })),
    ...(withIndex ? { [`${L}index.json`]: { type: 'pg:index', 'pg:version': 1, title: 'Library', layers, folders } } : {}),
  };
}

async function read(docs: Record<string, unknown>, node: { url: string; load?: PortolanLoad; allowedLayers?: string | string[]; deniedLayers?: string | string[] }, maxCatalogs?: number) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url.replace(L, ''));
    if (!(url in docs)) throw new Error(`HTTP 404 reading ${url}`);
    return structuredClone(docs[url]);
  };
  const tree = await readPortolanTree(node.url, get, { load: node.load, filter: portolanFilter(node), ...(maxCatalogs ? { maxCatalogs } : {}) });
  return { tree, asked, shape: shape(tree.children) };
}
/** `Folder(child, child)`, an unread folder as `Folder…`. */
const shape = (entries: PortolanEntry[]): string => entries.map((e) =>
  e.type === 'layer' ? e.title : e.children ? `${e.title}(${shape(e.children)})` : `${e.title}…`).join(', ');

const WHOLE = 'Europe(Belgium(Adressen BE), Netherlands(Adressen, Hoogte)), Wereld';

test('portolan tree: a library with an index is read whole in two requests', async () => {
  const { tree, asked, shape } = await read(library(true), { url: `${L}catalog.json` });
  assert.equal(tree.title, 'Library');
  assert.equal(shape, WHOLE, 'folders first, by title; the empty folder and the tile service left out');
  assert.deepEqual(asked, ['catalog.json', 'index.json']);
});

test('portolan tree: a folder of a library finds the index through its root link', async () => {
  const { tree, asked, shape } = await read(library(true), { url: `${L}europe/catalog.json` });
  assert.equal(tree.title, 'Europe');
  assert.equal(shape, 'Belgium(Adressen BE), Netherlands(Adressen, Hoogte)');
  assert.deepEqual(asked, ['europe/catalog.json', 'catalog.json', 'index.json']);
});

test('portolan tree: without an index, auto reads one level and all reads every folder', async () => {
  const auto = await read(library(false), { url: `${L}catalog.json` });
  assert.equal(auto.shape, 'Europe…, Leeg…, Wereld');
  assert.deepEqual(auto.asked, ['catalog.json']);
  const all = await read(library(false), { url: `${L}catalog.json`, load: 'all' });
  assert.equal(all.shape, WHOLE, 'the same tree as from the index');
});

test('portolan tree: on-expand leaves the index alone', async () => {
  const { asked, shape } = await read(library(true), { url: `${L}catalog.json`, load: 'on-expand' });
  assert.equal(shape, 'Europe…, Leeg…, Wereld');
  assert.deepEqual(asked, ['catalog.json']);
});

test('portolan tree: past the limit, folders stay to be opened instead of disappearing', async () => {
  const { shape } = await read(library(false), { url: `${L}catalog.json`, load: 'all' }, 2);
  assert.equal(shape, 'Europe(Belgium…, Netherlands…), Wereld');
});

test('portolan tree: an index that is missing or does not know the folder falls back to the folders', async () => {
  const broken = library(true);
  delete broken[`${L}index.json`];
  assert.equal((await read(broken, { url: `${L}catalog.json` })).shape, 'Europe…, Leeg…, Wereld');
  const stale = library(true);
  (stale[`${L}index.json`] as { layers: unknown[]; folders: unknown[] }) = { type: 'pg:index', layers: layers.slice(3), folders: folders.slice(0, 1) } as never;
  assert.equal((await read(stale, { url: `${L}europe/catalog.json` })).shape, 'Belgium…, Netherlands…');
});

test('portolan tree: a folder that cannot be read stays unread; the rest is there', async () => {
  const docs = library(false);
  delete docs[`${L}europe/be/catalog.json`];
  assert.equal((await read(docs, { url: `${L}catalog.json`, load: 'all' })).shape, 'Europe(Belgium…, Netherlands(Adressen, Hoogte)), Wereld');
});

for (const load of ['auto', 'all'] as const) {
  const docs = library(load === 'auto');
  test(`portolan tree: allowedLayers and deniedLayers (${load === 'auto' ? 'from the index' : 'walking the folders'})`, async () => {
    const shapeOf = async (lists: object) => (await read(docs, { url: `${L}catalog.json`, load, ...lists })).shape;
    assert.equal(await shapeOf({ allowedLayers: ['adressen'] }), 'Europe(Belgium(Adressen BE), Netherlands(Adressen))', 'a name matches at any depth');
    assert.equal(await shapeOf({ allowedLayers: ['europe/nl/adressen'] }), 'Europe(Netherlands(Adressen))', 'a path matches one');
    assert.equal(await shapeOf({ allowedLayers: 'wereld, europe/nl' }), 'Wereld, Europe(Netherlands(Adressen, Hoogte))', 'a folder brings what is in it');
    assert.equal(await shapeOf({ allowedLayers: ['europe/nl/hoogte', 'europe/nl/adressen'] }), 'Europe(Netherlands(Hoogte, Adressen))', 'in the order of the list');
    assert.equal(await shapeOf({ deniedLayers: ['be', 'hoogte'] }), 'Europe(Netherlands(Adressen)), Wereld');
    assert.equal(await shapeOf({ allowedLayers: ['europe'], deniedLayers: ['europe/be'] }), 'Europe(Netherlands(Adressen, Hoogte))', 'denied wins');
    assert.equal(await shapeOf({ allowedLayers: ['nl/adressen'] }), '', 'a path starts at the catalog of the node');
  });
}

test('portolan tree: paths in the lists are relative to the folder the node names', async () => {
  const { shape } = await read(library(true), { url: `${L}europe/catalog.json`, allowedLayers: ['nl/adressen'] });
  assert.equal(shape, 'Netherlands(Adressen)');
});

test('portolan tree: per opened folder, only folders that can hold an allowed layer are shown', async () => {
  const shapeOf = async (allowedLayers: string[]) => (await read(library(true), { url: `${L}catalog.json`, load: 'on-expand', allowedLayers })).shape;
  assert.equal(await shapeOf(['europe/nl/adressen']), 'Europe…');
  assert.equal(await shapeOf(['adressen']), 'Europe…, Leeg…', 'a bare name may be in any folder');
});

test('portolan tree: a single collection, and links that are not http(s)', async () => {
  const docs = {
    [`${L}x/collection.json`]: { type: 'Collection', id: 'x', title: 'One layer', assets: {}, links: [] },
    [`${L}catalog.json`]: catalog('L', null, link('child', 'javascript:alert(1)', 'Bad'), link('child', './wijken.json', 'Wijken')),
    [`${L}wijken.json`]: { type: 'Collection', title: 'Wijken', assets: {}, links: [] },
  };
  assert.equal((await read(docs, { url: `${L}x/collection.json` })).shape, 'One layer');
  assert.equal((await read(docs, { url: `${L}catalog.json` })).shape, 'Wijken', 'a collection under another file name is a layer');
  await assert.rejects(read({ [`${L}style.json`]: { version: 8 } }, { url: `${L}style.json` }), /not a Portolan catalog/);
});

test('portolan tree: a permalink may open only what the node offers', () => {
  const node = { url: `${L}europe/catalog.json`, deniedLayers: ['be'] };
  assert.equal(nodeOffers(node, `${L}europe/nl/adressen/collection.json`), true);
  assert.equal(nodeOffers(node, `${L}europe/be/adressen/collection.json`), false, 'denied');
  assert.equal(nodeOffers(node, `${L}wereld/collection.json`), false, 'outside the folder');
  assert.equal(nodeOffers(node, 'https://elsewhere.example.test/data/europe/nl/adressen/collection.json'), false);
  assert.equal(nodeOffers(node, `${L}europe/nl/../../wereld/collection.json`), false, 'a path that climbs out');
});

test('portolan tree node: validation', () => {
  const check = (node: object) => {
    const r = validateConfig({ map: { type: 'maplibre', center: [5, 52], zoom: 6 }, layerData: { sources: [], layers: [] }, catalog: { tree: [node], sources: [], layers: [] } });
    const of = (list: { path: string; message: string }[]) => list.filter((m) => m.path.startsWith('catalog.tree')).map((m) => m.path.replace('catalog.tree[0]', ''));
    return { errors: of(r.errors), warnings: of(r.warnings) };
  };
  assert.deepEqual(check({ type: 'portolan', url: `${L}catalog.json`, load: 'all', allowedLayers: ['a'], deniedLayers: 'b,c' }), { errors: [], warnings: [] });
  assert.deepEqual(check({ type: 'portolan', load: 'static' }).errors, ['.url', '.load']);
  assert.deepEqual(check({ type: 'portolan', url: 'x', tilecacheUrl: 'y' }).warnings, ['.tilecacheUrl']);
  assert.deepEqual(check({ type: 'getcapabilities', url: 'x', load: 'all' }).warnings, ['.load']);
});
