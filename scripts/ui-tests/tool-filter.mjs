import { appUrl } from './lib/fixture-config.mjs';

/**
 * UI Test: Filter tool.
 *
 * A filter is a filter: what does not pass is gone, for every tool. The
 * "towns" layer has an old-style filter of its own (cities only), and
 * "town-outlines" draws from the same GeoJSON source.
 *
 * 1. By default a new layer is made: it holds only what passes, keeps the
 *    original's own filter, and the original is hidden.
 * 2. "Filter this layer itself" cuts the layer's own data down. The source it
 *    shared is split off first, so the outlines keep every town.
 * 3. Clear gives the data back; a link restores both kinds.
 */

const CONFIG_PATH = '/testpages/fixtures/filter.json';
const PLACES = { 'Big city': [2, 52], 'Small city': [5, 52], 'Big village': [8, 52] };

async function drawn(page, layerId) {
  return page.evaluate(async ([places, id]) => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const found = [];
    for (const [name, lngLat] of Object.entries(places)) {
      const hits = await adapter.queryService.queryFeatures({ pixel: adapter.project(lngLat), lngLat }, { layerIds: [id] }).catch(() => []);
      if (hits.some((hit) => hit.properties?.name === name)) found.push(name);
    }
    return found.sort().join(', ');
  }, [PLACES, layerId]);
}

async function expectDrawn(page, layerId, expected, what) {
  const started = Date.now();
  let got;
  do {
    got = await drawn(page, layerId);
    if (got === expected) return;
    await page.waitForTimeout(250);
  } while (Date.now() - started < 15_000);
  throw new Error(`${what}: expected ${layerId} to draw "${expected}", it draws "${got}"`);
}

/** The names in each source a layer draws from, joined: what every tool reads. */
async function data(page, layerId) {
  return page.evaluate(async (id) => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const entry = adapter.store.getState().mapLayers?.[id];
    if (!entry) return null;
    const ids = entry.sublayers?.length ? [...new Set(entry.sublayers.map((s) => `${id}:${s.source}`))] : [entry.sourceId];
    return ids.map((sid) => adapter.getSourceData(sid)?.features?.map((f) => f.properties.name).sort().join(', ')).join(' | ');
  }, layerId);
}

async function expectData(page, layerId, expected, what) {
  const started = Date.now();
  let got;
  do {
    got = await data(page, layerId);
    if (got === expected) return;
    await page.waitForTimeout(250);
  } while (Date.now() - started < 10_000);
  throw new Error(`${what}: expected ${layerId} to hold "${expected}", it holds "${got}"`);
}

async function openTool(page, id) {
  await page.waitForFunction((name) => document.querySelector(`webmapx-toolbar sl-button[name="${name}"]`)
    && customElements.get(`webmapx-${name}-tool`), id, { timeout: 20_000 });
  await page.locator(`webmapx-toolbar sl-button[name="${id}"]`).click();
  await page.waitForFunction((name) => document.querySelector(`webmapx-${name}-tool`)?.active, id, { timeout: 10_000 });
}

/** Chooses an option of a panel's select by its label. */
async function choose(page, label, option) {
  const listed = page.waitForFunction(([name, text]) => {
    const tool = document.querySelector('webmapx-filter-tool');
    const select = [...tool.shadowRoot.querySelectorAll('sl-select')].find((el) => el.label === name);
    return select && !select.disabled
      && [...select.querySelectorAll('sl-option')].some((el) => el.textContent.trim() === text);
  }, [label, option], { timeout: 10_000 });
  await listed.catch(async () => {
    const panel = await page.evaluate(() => {
      const tool = document.querySelector('webmapx-filter-tool');
      return { layer: tool.layerId, fields: tool.fields, reading: tool.reading, conditions: tool.conditions, text: tool.shadowRoot.textContent.replace(/\s+/g, ' ') };
    });
    throw new Error(`no option "${option}" under "${label}": ${JSON.stringify(panel)}`);
  });
  await page.evaluate(([name, text]) => {
    const tool = document.querySelector('webmapx-filter-tool');
    const select = [...tool.shadowRoot.querySelectorAll('sl-select')].find((el) => el.label === name);
    select.value = [...select.querySelectorAll('sl-option')].find((el) => el.textContent.trim() === text).value;
    select.dispatchEvent(new CustomEvent('sl-change', { bubbles: true, composed: true }));
  }, [label, option]);
}

async function fillValue(page, text) {
  await page.locator('webmapx-filter-tool .value input').fill(text);
  await page.locator('webmapx-filter-tool .main-action').click();
}

export async function run({ page, engine, baseUrl }) {
  await page.goto(appUrl(baseUrl, { config: CONFIG_PATH }), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(async () => {
    const adapter = await document.querySelector('webmapx-map')?.getAdapterAsync?.();
    return adapter?.store.getState().mapLayers?.towns;
  }, undefined, { timeout: 45_000 });
  await expectDrawn(page, 'towns', 'Big city, Small city', `${engine}, before`);

  // 1. A new layer.
  await openTool(page, 'filter');
  await choose(page, 'Layer', 'Towns');
  await choose(page, 'Attribute', 'pop');
  await choose(page, 'Test', 'is more than');
  await fillValue(page, '500');
  await expectDrawn(page, 'towns-filtered', 'Big city', `${engine}, new layer`);
  await expectData(page, 'towns-filtered', 'Big city, Big village', `${engine}, new layer`);
  await expectData(page, 'towns', 'Big city, Big village, Small city', `${engine}, original after a new layer`);
  const hidden = await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const layers = adapter.store.getState().mapLayers;
    return { original: layers.towns.visible, label: layers['towns-filtered']?.label, saved: adapter.store.getState().toolStates?.filter };
  });
  if (hidden.original !== false) throw new Error(`${engine}: the original stays visible beside the new layer`);
  if (hidden.label !== 'Towns: pop is more than 500') throw new Error(`${engine}: new layer named "${hidden.label}"`);

  // 2. In place, on a source another layer draws from too.
  await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    adapter.setLayerVisibility('towns', true);
  });
  await choose(page, 'Layer', 'Towns');
  await page.locator('webmapx-filter-tool sl-checkbox').click();
  await choose(page, 'Attribute', 'name');
  await choose(page, 'Test', 'starts with');
  await fillValue(page, 'small');
  await expectData(page, 'towns', 'Small city', `${engine}, in place`);
  await expectDrawn(page, 'towns', 'Small city', `${engine}, in place`);
  await expectData(page, 'town-outlines', 'Big city, Big village, Small city', `${engine}, the layer sharing the source`);

  // It belongs to the layer: closing the panel leaves it on.
  await page.locator('webmapx-toolbar sl-button[name="filter"]').click();
  await expectData(page, 'towns', 'Small city', `${engine}, panel closed`);
  await page.locator('webmapx-toolbar sl-button[name="filter"]').click();

  // 3. Clear gives it all back.
  await page.locator('webmapx-filter-tool .clear').click();
  await expectData(page, 'towns', 'Big city, Big village, Small city', `${engine}, cleared`);
  await expectDrawn(page, 'towns', 'Big city, Small city', `${engine}, cleared`);

  // As a link restores it, with the panel's own state gone.
  await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const filter = { match: 'all', conditions: [{ field: 'name', kind: 'string', operator: 'startsWith', value: 'big' }] };
    adapter.store.dispatch({ toolRestore: { filter: {
      towns: { filter, mode: 'data' },
      'towns-from-link': { filter, mode: 'layer', from: 'towns' },
    } } }, 'INIT');
  });
  await expectData(page, 'towns', 'Big city, Big village', `${engine}, in place from a link`);
  await expectData(page, 'towns-from-link', 'Big city, Big village', `${engine}, new layer from a link`);
  await expectDrawn(page, 'towns-from-link', 'Big city', `${engine}, new layer from a link`);
}

export const engines = ['maplibre', 'openlayers', 'leaflet', 'cesium'];
