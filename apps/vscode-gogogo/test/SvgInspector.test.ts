import assert from 'node:assert/strict';
import test from 'node:test';
import { SvgInspector, SvgRuntime } from '@svgframe/svg-tools';

test('inspects a percentage-width SVG through the tolerant syntax fallback', () => {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 640 480">' +
    '<style>rect{fill:red}</style>' +
    '<rect id="card" x="10" y="20" width="100" height="50"/>' +
    '<path id="arrow" d="M 10 10 L 50 50"/>' +
    '</svg>';
  const result = new SvgInspector(SvgRuntime.create()).inspectSource('generic.svg', source);

  assert.equal(result.width, 640);
  assert.equal(result.height, 480);
  assert.equal(result.elements, 3);
  assert.equal(result.kinds['style'], 1);
  assert.equal(result.kinds['rect'], 1);
  assert.equal(result.kinds['path'], 1);
  assert.deepEqual(result.rootChildren, ['style', 'card', 'arrow']);
});
