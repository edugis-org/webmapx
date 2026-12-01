// Setup page: a config that names a tool by its old name (a tool-registry alias)
// shows that tool ticked under its current name, and saves it under that name.
//
// Before, a config saying `view-mode` showed Projection unticked — the page lists
// tools under their current names only — and ticking it put the same tool on the
// map twice, once under each name.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURE_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/demo.json');
const OLD_NAMES_URL = '/tests/fixtures/old-tool-names.json';

// Setup runs in a browser context of its own: the runner's context sends a Referer
// header with every request, and Chrome then refuses setup's preview iframes, so
// the page never finishes opening.
export async function run({ page, baseUrl }) {
  const context = await page.context().browser().newContext({ viewport: { width: 1400, height: 900 } });
  try {
    await drive(await context.newPage(), baseUrl);
  } finally {
    await context.close();
  }
}

/** The fixture with its time slider under the old spelling and the projection tool added as `view-mode`. */
async function oldNamesConfig() {
  const config = JSON.parse(await readFile(FIXTURE_FILE, 'utf8'));
  for (const [key, section] of Object.entries(config.tools ?? {})) {
    const items = section?.type === 'toolbar' ? section.items : null;
    const slider = items?.find(item => item.type === 'timeSlider');
    if (!slider) continue;
    slider.id = 'time-slider';
    slider.type = 'time-slider';
    items.push({ id: 'view-mode', type: 'view-mode', enabled: true });
    return { config, toolbarKey: key };
  }
  throw new Error('fixture has no toolbar with a timeSlider item');
}

async function drive(page, baseUrl) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const expect = (ok, what, detail = '') => { if (!ok) throw new Error(`${what}${detail ? ` (${detail})` : ''}`); };

  const { config, toolbarKey } = await oldNamesConfig();
  await page.route(`**${OLD_NAMES_URL}`, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(config) }));

  await page.goto(`${baseUrl}/testpages/setup.html?config=${encodeURIComponent(OLD_NAMES_URL)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#ui input[data-tool]').length > 2, undefined, { timeout: 30_000 });

  const box = (tool) => page.locator(`#ui input[data-tool="${tool}"][data-toolbar="${toolbarKey}"]`);
  for (const [current, old] of [['projection', 'view-mode'], ['timeSlider', 'time-slider']]) {
    expect(await box(current).count() === 1, `${current} is listed`);
    expect(await box(current).isChecked(), `"${old}" in the config shows ${current} ticked`);
    expect(await page.locator(`#ui input[data-tool="${old}"]`).count() === 0, `the old name "${old}" is not listed as a tool of its own`);
  }

  // What Download config would save: the page hands it to a link as a blob URL and
  // revokes that straight after, so keep the link's target and read the blob.
  const saved = await page.evaluate(async () => {
    let href = null;
    const click = HTMLAnchorElement.prototype.click;
    const revoke = URL.revokeObjectURL;
    HTMLAnchorElement.prototype.click = function () { if (this.download) href = this.href; else click.call(this); };
    URL.revokeObjectURL = () => {};
    try {
      document.getElementById('btn-download').click();
      return href ? await (await fetch(href)).json() : null;
    } finally {
      HTMLAnchorElement.prototype.click = click;
      URL.revokeObjectURL = revoke;
    }
  });
  expect(saved, 'Download config produced a config');
  const types = (saved.tools?.[toolbarKey]?.items ?? []).map(item => item.type);
  expect(types.filter(t => t === 'projection').length === 1, 'the saved config has the projection tool once', types.join(', '));
  expect(types.includes('timeSlider'), 'the saved config has timeSlider', types.join(', '));
  expect(!types.includes('view-mode') && !types.includes('time-slider'), 'the saved config uses no old names', types.join(', '));

  expect(errors.length === 0, 'no page errors', errors.join(' | '));
}

// Setup is the same page whatever the map engine: run it once.
export const engines = ['maplibre'];
