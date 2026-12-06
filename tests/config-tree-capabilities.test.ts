import test from 'node:test';
import assert from 'node:assert/strict';

import { validateConfig } from '../src/config/validator';

function configWithTree(tree: unknown[]) {
  return {
    map: { type: 'maplibre', center: [5, 52], zoom: 6 },
    layerData: { sources: [], layers: [] },
    catalog: { tree, sources: [], layers: [] },
  };
}

function messagesFor(tree: unknown[]) {
  const result = validateConfig(configWithTree(tree));
  return {
    errors: result.errors.map((e) => `${e.path}: ${e.message}`),
    // Only the tree's own messages: a bare `catalog` section is itself deprecated.
    warnings: result.warnings.filter((w) => w.path.startsWith('catalog.tree')).map((w) => `${w.path}: ${w.message}`),
  };
}

const CAPS_URL = 'https://service.pdok.nl/kadaster/plu/wms/v1_0?request=GetCapabilities&service=WMS';

test('tree capabilities node: its fields are known keys, and a label is optional', () => {
  const { errors, warnings } = messagesFor([
    {
      label: 'Plans',
      children: [
        { type: 'getcapabilities', url: CAPS_URL, allowedLayers: ['enkelbestemming', 'dubbelbestemming'] },
        { type: 'capabilities', url: CAPS_URL, deniedLayers: 'a,b', tilecacheUrl: ['https://t1.example.org/tiles', 'https://t2.example.org/tiles'] },
      ],
    },
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test('tree capabilities node: needs a url, and layer lists of strings', () => {
  const { errors } = messagesFor([{ type: 'getcapabilities', allowedLayers: [1], tilecacheUrl: 5 }]);
  assert.ok(errors.some((e) => e.startsWith('catalog.tree[0].url:')));
  assert.ok(errors.some((e) => e.startsWith('catalog.tree[0].allowedLayers:')));
  assert.ok(errors.some((e) => e.startsWith('catalog.tree[0].tilecacheUrl:')));
});

test('tree capabilities node: an unknown type is an error', () => {
  const { errors } = messagesFor([{ type: 'wfs', url: CAPS_URL }]);
  assert.ok(errors.some((e) => e.startsWith('catalog.tree[0].type:')));
});

test('tree node: capabilities fields without the type are flagged as unused', () => {
  const { warnings } = messagesFor([{ label: 'Plans', url: CAPS_URL, allowedLayers: 'x', children: [] }]);
  assert.ok(warnings.some((w) => w.startsWith('catalog.tree[0].url:') && w.includes('getcapabilities')));
  assert.ok(warnings.some((w) => w.startsWith('catalog.tree[0].allowedLayers:')));
});
