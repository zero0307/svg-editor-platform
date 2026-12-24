import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));

test('publishes the SVG Gogogo extension and its five commands', () => {
  assert.equal(manifest.displayName, 'SVG Gogogo');
  assert.equal(manifest.name, 'svg-gogogo');
  assert.deepEqual(
    manifest.contributes.commands.map((command: { command: string }) => command.command),
    [
      'svgGogogo.inspect',
      'svgGogogo.proofread',
      'svgGogogo.createFlowchart',
      'svgGogogo.createSketch',
      'svgGogogo.createSketchFromScene',
    ],
  );
  assert.ok(manifest.dependencies['@svgframe/svg-tools']);
});

test('keeps the old SVGFrame SVG extension out of this bundle', () => {
  assert.equal(manifest.displayName.includes('SVGFrame'), false);
  assert.equal(JSON.stringify(manifest.contributes).includes('SVGFrame'), false);
});
