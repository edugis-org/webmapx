import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import {
    bindStyleToCollection,
    collectionStyles,
    fallbackStyle,
    isStacCollection,
    isStacItem,
    itemAsCollection,
    MAX_SOURCE_ROWS,
    mosaicStyle,
    ownStyleLayers,
    portolanLayerMetadata,
    rasterStyle,
    MAX_ITEM_LAYERS,
    readPortolanCollection,
    resolveWrappedUrl,
} from '../src/utils/portolan-collection';
import { cogColormap } from '../src/map/archive-urls';

/** The spec's reference catalog, as hosted; fixtures are its documents (tests/fixtures/portolan/NOTICE.md). */
const BASE = 'https://data.source.coop/portolan-mirrors/portolan-spec-examples/portolan-reference/main';
const PROVINCES_URL = `${BASE}/boundaries/netherlands-provinces/collection.json`;
const COUNTRIES_URL = `${BASE}/reference/natural-earth-countries/collection.json`;

async function fixture(name: string): Promise<Record<string, unknown>> {
    return JSON.parse(await readFile(path.join(process.cwd(), 'tests', 'fixtures', 'portolan', name), 'utf8'));
}

test('a wrapped URL is resolved inside its wrapper, not mangled by URL', () => {
    const style = `${BASE}/boundaries/netherlands-provinces/styles/provinces.json`;
    assert.equal(
        resolveWrappedUrl('pmtiles://../netherlands-provinces.pmtiles', style),
        `pmtiles://${BASE}/boundaries/netherlands-provinces/netherlands-provinces.pmtiles`,
    );
    assert.equal(resolveWrappedUrl('pmtiles://https://a.org/x.pmtiles', style), 'pmtiles://https://a.org/x.pmtiles');
    assert.equal(resolveWrappedUrl('https://t.org/{z}/{x}/{y}.png', style), 'https://t.org/{z}/{x}/{y}.png');
});

test('a vector collection with a visual asset is drawn from its PMTiles', async () => {
    const doc = await fixture('netherlands-provinces/collection.json');
    assert.ok(isStacCollection(doc));
    const info = readPortolanCollection(doc, PROVINCES_URL);

    assert.equal(info.renderPath, 'tiles');
    assert.equal(info.visual?.href, `${BASE}/boundaries/netherlands-provinces/netherlands-provinces.pmtiles`);
    assert.deepEqual(info.visual?.layers, ['netherlands-provinces']);
    assert.equal(info.data?.format, 'geoparquet');
    assert.equal(info.title, 'Netherlands Provinces');
    assert.deepEqual(info.bbox, [3.307938, 50.750367, 7.227498, 53.576423]);
    assert.equal(info.attribution, '© Kadaster / PDOK, CC-BY-4.0');
    assert.equal(info.rowCount, 12);
    assert.ok(info.columns.some((c) => c.name === 'naam'));
});

test('styles are the style-role assets, the default first, each with its title', async () => {
    const styles = collectionStyles(await fixture('netherlands-provinces/collection.json'), PROVINCES_URL);

    assert.deepEqual(styles.map((s) => s.key), ['style-provinces', 'style-labeled', 'style-randstad', 'style-boundaries']);
    assert.equal(styles[0].isDefault, true);
    assert.equal(styles.filter((s) => s.isDefault).length, 1);
    assert.equal(styles[0].title, 'Provinces by name');
    assert.equal(styles[1].href, `${BASE}/boundaries/netherlands-provinces/styles/labeled.json`);
});

test('the default is found by role, wherever it sits; a lone unmarked style is the default', () => {
    const asset = (roles: string[], title: string) => ({ href: `./styles/${title}.json`, type: 'application/vnd.mapbox.style+json', roles, title });
    const marked = collectionStyles({ type: 'Collection', assets: { a: asset(['style'], 'a'), b: asset(['style', 'default'], 'b') } }, PROVINCES_URL);
    assert.deepEqual(marked.map((s) => [s.key, s.isDefault]), [['b', true], ['a', false]]);

    const lone = collectionStyles({ type: 'Collection', assets: { only: asset(['style'], 'only') } }, PROVINCES_URL);
    assert.equal(lone[0].isDefault, true);
});

test('a style href that is not http(s) is never offered', () => {
    const styles = collectionStyles({
        type: 'Collection',
        assets: {
            evil: { href: 'javascript:alert(1)', roles: ['style'] },
            data: { href: 'data:application/json,{}', roles: ['style'] },
            ok: { href: './ok.json', roles: ['style'] },
        },
    }, PROVINCES_URL);
    assert.deepEqual(styles.map((s) => s.key), ['ok']);
});

test('styles named only in a legacy portolan:styles manifest are still found', () => {
    const styles = collectionStyles({
        type: 'Collection',
        'portolan:styles': [{ name: 'old', href: './styles/old.json' }],
        assets: { 'style-new': { href: './styles/new.json', roles: ['style'], title: 'New' } },
    }, PROVINCES_URL);
    assert.deepEqual(styles.map((s) => s.key), ['style-new', 'old']);
});

test('the default style is bound to the collection PMTiles, its relative source resolved', async () => {
    const info = readPortolanCollection(await fixture('netherlands-provinces/collection.json'), PROVINCES_URL);
    const styleUrl = info.styles[0].href;
    const bound = bindStyleToCollection(await fixture('netherlands-provinces/styles/labeled.json'), styleUrl, info);

    assert.deepEqual((bound?.sources as Record<string, unknown>).data, {
        type: 'vector',
        url: `pmtiles://${info.visual?.href}`,
        attribution: '© Kadaster / PDOK, CC-BY-4.0',
    });
    const layers = bound?.layers as Array<Record<string, unknown>>;
    assert.deepEqual(layers.map((l) => l.type), ['fill', 'symbol']);
    assert.equal(layers[0]['source-layer'], 'netherlands-provinces');
});

test('a small collection without PMTiles is drawn from its GeoParquet as GeoJSON', async () => {
    const info = readPortolanCollection(await fixture('natural-earth-countries/collection.json'), COUNTRIES_URL);
    assert.equal(info.renderPath, 'geoparquet');

    // The reference style points a `vector` source at the .parquet file, which MapLibre cannot read.
    const bound = bindStyleToCollection(await fixture('natural-earth-countries/styles/continents.json'), info.styles[0].href, info);
    assert.deepEqual((bound?.sources as Record<string, unknown>).data, {
        type: 'geojson',
        data: `geoparquet://${BASE}/reference/natural-earth-countries/natural-earth-countries.parquet`,
        attribution: info.attribution,
    });
    assert.ok((bound?.layers as Array<Record<string, unknown>>).every((l) => !('source-layer' in l)));
});

test('a large collection without PMTiles is not drawn at all', async () => {
    const doc = await fixture('natural-earth-countries/collection.json');
    const info = readPortolanCollection({ ...doc, 'table:row_count': MAX_SOURCE_ROWS + 1 }, COUNTRIES_URL);
    assert.equal(info.renderPath, 'none');
    assert.match(info.notDrawable ?? '', /too large/);
});

test('a source the collection does not own is kept, resolved against the style', async () => {
    const info = readPortolanCollection(await fixture('netherlands-provinces/collection.json'), PROVINCES_URL);
    const bound = bindStyleToCollection({
        version: 8,
        sources: { data: { type: 'vector', url: 'pmtiles://../netherlands-provinces.pmtiles' }, base: { type: 'raster', tiles: ['../tiles/{z}/{x}/{y}.png'] } },
        layers: [],
    }, info.styles[0].href, info);
    assert.deepEqual((bound?.sources as Record<string, Record<string, unknown>>).base.tiles, [`${BASE}/boundaries/netherlands-provinces/tiles/{z}/{x}/{y}.png`]);
});

test('a raster is drawn from its COG: as an image, in its published colours, or as relief', async () => {
    const url = `${BASE}/raster/sample-cog/collection.json`;
    const doc = await fixture('sample-cog/collection.json');
    const photo = readPortolanCollection(doc, url);
    assert.equal(photo.renderPath, 'raster');
    assert.equal(photo.notDrawable, undefined);
    assert.equal(photo.raster?.crs, 'EPSG:32618');
    const source = (style: any) => style.sources.data;
    assert.equal(source(rasterStyle(photo)).url, `cog://${BASE}/raster/sample-cog/sample-cog.tif`);
    assert.equal(source(rasterStyle(photo)).crs, 'EPSG:32618');

    const data = { href: './d.tif', type: 'image/tiff; application=geotiff; profile=cloud-optimized', roles: ['data'], bands: [{ data_type: 'float32' }] };
    const table = (color: string, isDefault = false) => ({ assets: ['data'], ...(isDefault ? { default: true } : {}), colormap: { type: 'step', stops: [{ value: 0, color }] } });
    const read = (extra: object, bands: unknown[] = data.bands) => readPortolanCollection({ type: 'Collection', id: 'd', assets: { data: { ...data, bands } }, ...extra }, url);

    const coloured = read({ 'pg:renders': { a: table('#111111'), b: table('#222222', true) }, 'pg:look': 'hillshade' });
    assert.equal(cogColormap(source(rasterStyle(coloured)).url)?.stops[0].color, '#222222');
    assert.equal(cogColormap(source(rasterStyle(coloured, 'a')).url)?.stops[0].color, '#111111');
    assert.deepEqual((portolanLayerMetadata(coloured) as any).portolan.styles.map((s: any) => s.key), ['b', 'a']);

    // A look chosen over the tables: the tables stay available by name.
    const shaded = read({ 'pg:renders': { a: table('#111111') }, 'pg:look': 'hillshade' });
    assert.deepEqual([source(rasterStyle(shaded)).type, source(rasterStyle(shaded)).url.endsWith('#dem')], ['raster-dem', true]);
    assert.ok(cogColormap(source(rasterStyle(shaded, 'a')).url));

    // Nothing said: grey between the published extremes, else relief; a photo stays a photo.
    const measured = read({}, [{ data_type: 'float32', statistics: { minimum: 2, maximum: 8 } }]);
    assert.deepEqual(cogColormap(source(rasterStyle(measured)).url)?.stops.map((s) => s.value), [2, 8]);
    assert.equal(source(rasterStyle(read({}))).type, 'raster-dem');
    assert.equal(source(rasterStyle(read({}, [{ data_type: 'uint8' }]))).type, 'raster');
});

test('map sheets: one COG per item, from the list of items', () => {
    const cog = { type: 'image/tiff; application=geotiff; profile=cloud-optimized', roles: ['data'] };
    const bands = (...names: string[]) => names.map((name) => ({ name }));
    const list = { href: './items.parquet', type: 'application/vnd.apache.parquet', roles: ['data', 'collection-mirror'] };
    const photos = readPortolanCollection({
        type: 'Collection', id: 'p', 'table:row_count': 4, 'table:primary_geometry': 'geometry', assets: { items: list },
        item_assets: { rgbnir: { ...cog, bands: bands('red', 'green', 'blue', 'nir') }, rgb: { ...cog, roles: ['data', 'visual'], bands: bands('red', 'green', 'blue') } },
    }, 'https://a.org/p/collection.json');
    assert.equal(photos.renderPath, 'geoparquet', 'the outlines, for a map that cannot draw the sheets');
    assert.deepEqual(photos.mosaic, { list: 'https://a.org/p/items.parquet', asset: 'rgb' });
    const style = mosaicStyle(photos, 10) as any;
    assert.equal(style.sources.sheets.url, 'cog://https://a.org/p/items.parquet#mosaic:rgb');
    assert.deepEqual(style.layers.map((l: any) => [l.type, l.minzoom, l.maxzoom]), [['fill', undefined, 10], ['raster', 10, undefined]]);

    // PolderGIS: the list is not the data, and there is a picture of the whole.
    const scans = readPortolanCollection({
        type: 'Collection', id: 's', 'pg:kind': 'mosaic',
        assets: { 'item-mirror': { ...list, roles: ['collection-mirror'] }, overview: { ...cog, href: './o.tif', roles: ['visual', 'overview'], 'proj:code': 'EPSG:3857' } },
    }, 'https://a.org/s/collection.json');
    assert.equal(scans.renderPath, 'mosaic');
    assert.deepEqual(scans.mosaic, { list: 'https://a.org/s/items.parquet', asset: 'data', overview: { href: 'https://a.org/s/o.tif', crs: 'EPSG:3857' } });
    assert.deepEqual((mosaicStyle(scans, 10) as any).layers.map((l: any) => l.source), ['overview', 'sheets']);

    // Measurements are not a picture: without colours for them only the outlines are drawn.
    const values = readPortolanCollection({ type: 'Collection', id: 'v', assets: { items: list }, item_assets: { data: { ...cog, bands: bands('depth') } } }, 'https://a.org/v/collection.json');
    assert.equal(values.mosaic, undefined);
});

test('a collection without a map of its own: its items are the maps', () => {
    const cog = { type: 'image/tiff; application=geotiff; profile=cloud-optimized', roles: ['data'], 'proj:code': 'EPSG:4326' };
    const links = [{ rel: 'item', href: './a/a.json', title: 'A' }, { rel: 'item', href: './b/b%20c.json' }, { rel: 'item', href: 'file:///etc/x' }];
    const doc = { type: 'Collection', id: 'c', license: 'CC-BY-4.0', providers: [{ name: 'Maker', roles: ['producer'] }], renders: { x: {} }, assets: {}, links };
    const info = readPortolanCollection(doc, 'https://a.org/c/collection.json');
    assert.equal(info.renderPath, 'none');
    assert.deepEqual(info.items, [{ title: 'A', url: 'https://a.org/c/a/a.json' }, { title: 'b c', url: 'https://a.org/c/b/b%20c.json' }]);
    const tiles = { ...doc, links: Array.from({ length: MAX_ITEM_LAYERS + 1 }, (_, i) => ({ rel: 'item', href: `./${i}.json` })) };
    assert.equal(readPortolanCollection(tiles, info.url).items, undefined, 'so many are tiles, not maps');
    const drawn = { ...doc, assets: { data: { ...cog, href: './d.tif' } } };
    assert.equal(readPortolanCollection(drawn, info.url).items, undefined, 'it has a map');

    // The first colours are about the second file, the next about the first.
    const item = {
        type: 'Feature', id: 'a', bbox: [1, 2, 3, 4], properties: { title: 'Item A' }, links: [],
        assets: { both: { ...cog, href: './both.tif' }, one: { ...cog, href: './one.tif' } },
        renders: {
            one: { assets: ['one'], rescale: [[0, 10]], colormap_name: 'ylgn' },
            two: { assets: ['both'], bidx: [2], rescale: [[0, 8]], colormap_name: 'magma' },
        },
    };
    assert.ok(isStacItem(item) && !isStacItem(doc));
    const map = readPortolanCollection(itemAsCollection(item, doc), 'https://a.org/c/a/a.json');
    assert.deepEqual([map.title, map.attribution, map.bbox, map.renderPath], ['Item A', '© Maker, CC-BY-4.0', [1, 2, 3, 4], 'raster']);
    const url = (key?: string) => (rasterStyle(map, key) as any).sources.data.url as string;
    assert.ok(url().startsWith('cog://https://a.org/c/a/one.tif#'));
    assert.equal(cogColormap(url())!.stops[0].color, '#ffffe5');
    assert.ok(url('two').startsWith('cog://https://a.org/c/a/both.tif#'));
    assert.equal(cogColormap(url('two'))!.band, 2);
});

test('a Zarr says that it is one', () => {
    const zarr = { data: { href: 'https://a.org/x.zarr', type: 'application/vnd.zarr; version=3', roles: ['data'] } };
    assert.equal(readPortolanCollection({ type: 'Collection', id: 'z', assets: zarr }, 'https://a.org/collection.json').notDrawable, 'Zarr is not supported');
});

test('table-only collections say why they are not drawn', async () => {

    const table = readPortolanCollection(await fixture('eurostat-electricity-prices/collection.json'), `${BASE}/tabular/eurostat-electricity-prices/collection.json`);
    assert.equal(table.renderPath, 'none');
    assert.equal(table.data?.format, 'parquet');
    assert.equal(fallbackStyle(table), null);
});

test('a collection without styles gets one unstyled layer per geometry kind', async () => {
    const doc = await fixture('netherlands-provinces/collection.json');
    const assets = Object.fromEntries(Object.entries(doc.assets as Record<string, { roles: string[] }>).filter(([, a]) => !a.roles.includes('style')));
    const info = readPortolanCollection({ ...doc, assets }, PROVINCES_URL);
    assert.equal(info.styles.length, 0);

    const style = fallbackStyle(info);
    const layers = style?.layers as Array<Record<string, unknown>>;
    assert.deepEqual(layers.map((l) => l.type), ['fill', 'line', 'circle']);
    assert.ok(layers.every((l) => l['source-layer'] === 'netherlands-provinces' && !('paint' in l)));
});

test('own style: the publisher layers are copied onto the config source, paint and source-layer intact', async () => {
    const info = readPortolanCollection(await fixture('netherlands-provinces/collection.json'), PROVINCES_URL);
    const doc = await fixture('netherlands-provinces/styles/labeled.json');
    const own = ownStyleLayers(info, 'provinces-source', { doc, url: info.styles[0].href });

    assert.equal(own?.dropped, 0);
    assert.deepEqual(own?.layers.map((l) => [l.type, l.source, l['source-layer']]), [
        ['fill', 'provinces-source', 'netherlands-provinces'],
        ['symbol', 'provinces-source', 'netherlands-provinces'],
    ]);
    const original = (doc.layers as Array<Record<string, unknown>>)[0];
    assert.deepEqual(own?.layers[0].paint, original.paint);
});

test('own style: a background and a basemap the style leans on are dropped, not copied', async () => {
    const info = readPortolanCollection(await fixture('netherlands-provinces/collection.json'), PROVINCES_URL);
    const own = ownStyleLayers(info, 's', {
        url: info.styles[0].href,
        doc: {
            version: 8,
            sources: { data: { type: 'vector', url: 'pmtiles://../netherlands-provinces.pmtiles' }, base: { type: 'raster', tiles: ['../t/{z}/{x}/{y}.png'] } },
            layers: [
                { id: 'bg', type: 'background' },
                { id: 'base', type: 'raster', source: 'base' },
                { id: 'fill', type: 'fill', source: 'data', 'source-layer': 'netherlands-provinces' },
            ],
        },
    });
    assert.deepEqual(own?.layers.map((l) => l.id), ['fill']);
    assert.equal(own?.dropped, 2);
});

test('own style: a GeoParquet collection loses source-layer, and no style falls back to plain layers', async () => {
    const info = readPortolanCollection(await fixture('natural-earth-countries/collection.json'), COUNTRIES_URL);
    const styled = ownStyleLayers(info, 's', { doc: await fixture('natural-earth-countries/styles/continents.json'), url: info.styles[0].href });
    assert.ok(styled && styled.layers.length > 0);
    assert.ok(styled.layers.every((l) => !('source-layer' in l) && l.source === 's'));

    const plain = ownStyleLayers(info, 's', null);
    assert.deepEqual(plain?.layers.map((l) => l.type), ['fill', 'line', 'circle']);
});

test('row count: the collection, else its data asset, else the PolderGIS name for it', async () => {
    const count = (collection: object, data: object) => readPortolanCollection({
        type: 'Collection', id: 'x', ...collection,
        assets: { data: { href: './x.parquet', type: 'application/vnd.apache.parquet', roles: ['data'], ...data } },
    }, 'https://lib.example.test/x/collection.json').rowCount;
    assert.equal(count({ 'table:row_count': 3 }, { 'pg:featureCount': 4 }), 3);
    assert.equal(count({}, { 'table:row_count': 5 }), 5);
    assert.equal(count({}, { 'pg:featureCount': 10091097 }), 10091097);
    assert.equal(count({}, {}), undefined);
});
