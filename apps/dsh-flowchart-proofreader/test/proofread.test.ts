import assert from 'node:assert/strict';
import test from 'node:test';
import { proofread } from '../src/proofread.js';

function svg(body: string) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200">' + body + '</svg>';
}
function node(id: string, x = 0, label = 'A') {
  return (
    '<rect id="' +
    id +
    '" x="' +
    x +
    '" y="0" width="20" height="20"/><text id="' +
    id +
    '-label" x="' +
    x +
    '" y="10">' +
    label +
    '</text>'
  );
}
test('reports an empty label and accepts a nonempty one', () => {
  assert.deepEqual(
    proofread(svg(node('a') + node('b', 40, ' '))).findings.map((f) => f.ids),
    [['b']],
  );
});
test('rejects invalid XML', () => assert.throws(() => proofread('<svg>')));

test('reports each overlapping pair once; touching borders do not overlap', () => {
  const report = proofread(svg(node('a') + node('b', 10) + node('c', 30)));
  assert.deepEqual(
    report.findings.map((f) => [f.rule, ...f.ids]),
    [['overlap', 'a', 'b']],
  );
});

test('accepts an endpoint on the border and identifies the detached end', () => {
  const line = '<line id="edge" x1="20" y1="10" x2="99" y2="10"/>';
  const findings = proofread(svg(node('a') + line)).findings;
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.rule, 'detached-endpoint');
  assert.deepEqual(findings[0]?.ids, ['edge']);
  assert.match(findings[0]!.message, /2 .*99, 10/);
});
