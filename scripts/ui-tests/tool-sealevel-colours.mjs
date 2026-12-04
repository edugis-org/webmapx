import { appUrl } from './lib/fixture-config.mjs';

/**
 * UI Test: the sea level tool keeps the viewer's colours.
 *
 * A colour given in the legend belongs to a role (Sea / Dry sea floor), not
 * to one class: when the slider moves a class into that role, it takes the
 * viewer's colour, and out of it, the colour of its new role. The edit goes
 * into the tool's permalink state, and a link carrying it draws it again.
 *
 * The fixture has three zones, flooding at -100, -20 and 0 m.
 */

const CONFIG_PATH = '/testpages/fixtures/sealevel.json';
const PINK = '#ff00ff';

async function openTool(page, id) {
  await page.waitForFunction((name) => document.querySelector(`webmapx-toolbar sl-button[name="${name}"]`)
    && customElements.get(`webmapx-${name}-tool`), id, { timeout: 20_000 });
  await page.locator(`webmapx-toolbar sl-button[name="${id}"]`).click();
  await page.waitForFunction((name) => document.querySelector(`webmapx-${name}-tool`)?.active, id, { timeout: 10_000 });
}

export async function run({ page, engine, baseUrl }) {
  await page.goto(appUrl(baseUrl, { config: CONFIG_PATH }), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(async () => {
    const adapter = await document.querySelector('webmapx-map')?.getAdapterAsync?.();
    return adapter?.store.getState().mapLayers?.zones;
  }, undefined, { timeout: 45_000 });
  await openTool(page, 'sealevel');

  const colours = await page.evaluate(async (pink) => {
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
    const sea = tool.water;

    // At the glacial low both deep zones are dry sea floor; recolour them as the legend does.
    await slide(-134);
    for (const id of ['zones--100', 'zones--20']) adapter.updateLayerStyle('zones', id, { 'fill-color': pink });
    await settle();
    // Flooded, they are sea again, in the sea colour. At -50 m the -100 zone
    // is sea and the -20 zone dry, so pink again.
    await slide(70);
    const flooded = paint('zones--20');
    await slide(-50);
    const partly = [paint('zones--100'), paint('zones--20')].join(' ');
    const saved = adapter.store.getState().toolStates?.sealevel?.p?.dry?.['fill-color'];
    return { sea, flooded, partly, saved, error: tool.error };
  }, PINK);

  if (colours.error) throw new Error(`${engine}: sea level: ${colours.error}`);
  const expected = { flooded: colours.sea, partly: `${colours.sea} ${PINK}`, saved: PINK };
  for (const [key, value] of Object.entries(expected)) {
    if (colours[key] !== value) throw new Error(`${engine}: sea level colours, ${key}: expected ${value}, got ${JSON.stringify(colours)}`);
  }

  // A link: level and the viewer's dry colour, panel state gone.
  await page.evaluate(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    adapter.store.dispatch({ toolRestore: { sealevel: { lv: -134, p: { dry: { 'fill-color': '#00ff00' } } } } }, 'INIT');
  });
  await page.waitForFunction(async () => {
    const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
    const sub = adapter.getSubLayers('zones')?.find((s) => s.id === 'zones--20');
    return sub?.paint?.['fill-color'] === '#00ff00';
  }, undefined, { timeout: 10_000 }).catch(async () => {
    const got = await page.evaluate(async () => {
      const adapter = await document.querySelector('webmapx-map').getAdapterAsync();
      return adapter.getSubLayers('zones')?.map((s) => [s.id, s.paint?.['fill-color']]);
    });
    throw new Error(`${engine}: link colour not drawn: ${JSON.stringify(got)}`);
  });
}

export const engines = ['maplibre', 'openlayers', 'leaflet', 'cesium'];
