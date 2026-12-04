import { appUrl } from './lib/fixture-config.mjs';

/**
 * UI Test: Filter tool, and the sea level tool keeping the viewer's colours.
 *
 * The "towns" layer has an old-style filter of its own (cities only). The test
 * filters it further through the panel, and asks the engine what it draws: the
 * big city must stay, the small one go, and the big village, which only the
 * layer's own filter keeps out, must not come back. Then Clear.
 */

const CONFIG_PATH = '/testpages/fixtures/filter.json';
const PLACES = { 'Big city': [2, 52], 'Small city': [5, 52], 'Big village': [8, 52] };

async function drawn(page) {
  return page.evaluate(async (places) => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const found = [];
    for (const [name, lngLat] of Object.entries(places)) {
      const hits = await adapter.queryService.queryFeatures({ pixel: adapter.project(lngLat), lngLat }, { layerIds: ['towns'] }).catch(() => []);
      if (hits.some((hit) => hit.properties?.name === name)) found.push(name);
    }
    return found.sort().join(', ');
  }, PLACES);
}

async function expectDrawn(page, expected, what) {
  const started = Date.now();
  let got;
  do {
    got = await drawn(page);
    if (got === expected) return;
    await page.waitForTimeout(250);
  } while (Date.now() - started < 15_000);
  throw new Error(`${what}: expected "${expected}", the map draws "${got}"`);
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

export async function run({ page, engine, baseUrl }) {
  await page.goto(appUrl(baseUrl, { config: CONFIG_PATH }), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(async () => {
    const adapter = await document.querySelector('webmapx-map')?.getAdapterAsync?.();
    return adapter?.store.getState().mapLayers?.towns;
  }, undefined, { timeout: 45_000 });
  await expectDrawn(page, 'Big city, Small city', `${engine}, before`);

  await openTool(page, 'filter');
  await choose(page, 'Layer', 'Towns');
  await choose(page, 'Attribute', 'pop');
  await choose(page, 'Test', 'is more than');
  const value = page.locator('webmapx-filter-tool .value input');
  await value.fill('500');
  await page.locator('webmapx-filter-tool .main-action').click();
  await expectDrawn(page, 'Big city', `${engine}, filtered`);

  // The filter is on the layer, so it outlives the panel and goes in a link.
  await page.waitForFunction(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    return adapter.store.getState().toolStates?.filter?.towns;
  }, undefined, { timeout: 5_000 });
  await page.locator('webmapx-toolbar sl-button[name="filter"]').click();
  await expectDrawn(page, 'Big city', `${engine}, panel closed`);
  await page.locator('webmapx-toolbar sl-button[name="filter"]').click();

  await page.locator('webmapx-filter-tool .clear').click();
  await expectDrawn(page, 'Big city, Small city', `${engine}, cleared`);

  // As a link restores it, with the panel's own state gone.
  await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    adapter.store.dispatch({ toolRestore: { filter: { towns: {
      match: 'all', conditions: [{ field: 'name', kind: 'string', operator: 'startsWith', value: 'small' }],
    } } } }, 'INIT');
  });
  await expectDrawn(page, 'Small city', `${engine}, from a link`);

  // Sea level: recolour the dry sea floor, flood it, dry it again.
  await openTool(page, 'sealevel');
  const colours = await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const tool = document.querySelector('webmapx-sealevel-tool');
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300));
    const paint = (id) => adapter.getSubLayers('zones').find((sub) => sub.id === id)?.paint?.['fill-color'];
    const slide = async (level) => {
      const input = tool.shadowRoot.querySelector('input[type="range"]');
      input.value = String(level);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };
    const started = Date.now();
    while (!paint('zones--20') && Date.now() - started < 10_000) await settle();
    await slide(-134);
    for (const id of ['zones--100', 'zones--20']) adapter.updateLayerStyle('zones', id, { 'fill-color': '#ff00ff' });
    await settle();
    await slide(70);
    const flooded = paint('zones--20');
    await slide(-134);
    const dry = [paint('zones--100'), paint('zones--20')].join(' ');
    const saved = adapter.store.getState().toolStates?.sealevel?.p?.dry?.['fill-color'];
    return { flooded, dry, saved, error: tool.error };
  });
  if (colours.error) throw new Error(`sea level: ${colours.error}`);
  if (colours.flooded !== '#aad3df' || colours.dry !== '#ff00ff #ff00ff' || colours.saved !== '#ff00ff') {
    throw new Error(`sea level colours: ${JSON.stringify(colours)}`);
  }
}

export const engines = ['maplibre', 'openlayers', 'leaflet', 'cesium'];
