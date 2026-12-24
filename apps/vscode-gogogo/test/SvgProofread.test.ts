import assert from 'node:assert/strict';
import test from 'node:test';
import { proofread } from '@svgframe/svg-tools';

test('proofreads a percentage-width SVG through the tolerant syntax fallback', () => {
  const source =
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 640 480">' +
    '<style>rect{fill:red}</style>' +
    '<rect id="start" x="0" y="0" width="160" height="60"/>' +
    '<text id="start-label" x="10" y="30">开始</text>' +
    '<rect id="end" x="240" y="0" width="160" height="60"/>' +
    '<text id="end-label" x="250" y="30">结束</text>' +
    '<line id="connector-1" x1="160" y1="30" x2="240" y2="30"/>' +
    '</svg>';
  const report = proofread(source);

  assert.equal(report.nodeCount, 2);
  assert.deepEqual(report.findings, []);
  assert.deepEqual(report.warnings, []);
});
