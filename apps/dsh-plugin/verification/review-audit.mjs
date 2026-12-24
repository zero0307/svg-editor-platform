import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { inspectVisual } from '../dist/src/visualCheck.js';
import { repairVisual } from '../dist/src/visualRepair.js';
import { editNode } from '../dist/src/directEdit.js';
import { insertArtwork } from '../dist/src/insertArtwork.js';
import { prepareNativeEdit } from '../dist/src/nativeEditCandidate.js';
import { parseSvg, nativeGraph } from '../dist/src/chartDocument.js';
import { contrast } from '../dist/src/stylePreview.js';
import { snapBounds } from '../dist/src/alignNodes.js';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const sample = await read('../demo/visual-review.svg');
const dense = await read('../demo/dense-connectors.svg');
const native = await read('../../../doc/evidence/dsh/presentation/cross-attention.svg');
const badRoute = await read('../../../doc/evidence/dsh/market-0.14.2/wire-natural.svg');
const group = (s, id) => parseSvg(s).ownerDocument.getElementById(id);
const rect = (s, id) => group(s, id).getElementsByTagName('rect')[0];
const label = (s, id) => group(s, id).getElementsByTagName('text')[0];
const input = await repairVisual(sample);
assert.equal(input.resolved.length, 3);
assert.equal(input.report.issues.length, 0);
const clean = input.source;
const counts = {};
const passed = (task) => (counts[task] = (counts[task] ?? 0) + 1);
const kinds = (s) => inspectVisual(s).report.issues.map((i) => i.kind);

for (let i = 1; i <= 5; i++) {
  const color = ['#93B9A8', '#A7BBAC', '#9EBCB3', '#CED5D3', '#92A9A2'][i - 1];
  const weak = clean.replace(/fill="#\w+">编辑初审/, 'fill="' + color + '">编辑初审');
  const dark = (await repairVisual(weak)).source;
  assert.ok(contrast(label(dark, 'node-review').getAttribute('fill'), '#D8F0E9') >= 4.5);
  assert.equal(dark.replace(/fill="#\w+">编辑初审/, 'fill="' + color + '">编辑初审'), weak);
  passed('contrast');

  const misaligned = clean
    .replace('x="230" y="183"', 'x="230" y="' + (183 + i * 0.8) + '"')
    .replace('x="303" y="225"', 'x="303" y="' + (225 + i * 0.8) + '"');
  const aligned = (await repairVisual(misaligned)).source;
  assert.equal(Number(rect(aligned, 'node-review').getAttribute('y')), 183);
  assert.equal(Number(label(aligned, 'node-review').getAttribute('y')), 225);
  passed('alignment');

  const oversized = sample.replace('font-size="20"', 'font-size="' + (17 + i * 0.7) + '"');
  const smaller = (await repairVisual(oversized)).source;
  assert.equal(label(smaller, 'node-check').textContent, '事实核查与终审确认');
  assert.ok(Number(label(smaller, 'node-check').getAttribute('font-size')) <= 15);
  assert.deepEqual(kinds(smaller), []);
  passed('overflow');

  const crossed = badRoute.replace('230 35', '230 ' + (30 + i));
  assert.ok(kinds(crossed).includes('crossing'));
  const routed = (await repairVisual(crossed)).source;
  const d = group(routed, 'upper').getAttribute('d');
  assert.notEqual(d, group(crossed, 'upper').getAttribute('d'));
  assert.equal(routed.replace(d, group(crossed, 'upper').getAttribute('d')), crossed);
  assert.deepEqual(kinds(routed), []);
  passed('crossing');

  const row = await editNode(dense, 'node-out-b', { label: '复核 ' + i });
  assert.equal(
    row,
    dense.replace('>复核</text></g>\n</svg>', '>复核 ' + i + '</text></g>\n</svg>'),
  );
  passed('duplicate');
  const added = insertArtwork(dense, 'id:upper', 'step-' + i, '复核 ' + i);
  assert.equal(
    rect(added.after, 'step-' + i).getAttribute('fill'),
    rect(dense, 'node-in-a').getAttribute('fill'),
  );
  assert.equal(group(added.after, 'step-' + i + '-in').getAttribute('marker-end'), 'url(#tip)');
  passed('artworkInsert');

  const inserted = await prepareNativeEdit(native, {
    operation: 'insert',
    nodeId: 'step-' + i,
    edgeId: 'out',
    label: '处理 ' + i,
    styleFrom: 'decoder',
    width: 112 + 2 * i,
    path: 'in.svg',
    output: 'out.svg',
  });
  const graph = (await nativeGraph(inserted.after)).graph;
  assert.equal(graph.nodes.length, 5);
  assert.equal(graph.edges.length, 4);
  assert.equal(graph.unresolvedEdges.length, 0);
  assert.equal(rect(inserted.after, 'step-' + i).getAttribute('width'), String(112 + 2 * i));
  passed('nativeInsert');

  const box = (x) => ({ x, y: 85, width: 90, height: 45 });
  const candidate = snapBounds(
    box(180 + i),
    [box(20), box(340)],
    { x: 0, y: 0, width: 500, height: 200 },
    5,
  );
  assert.equal(candidate.box.x, 180);
  assert.equal(candidate.guides.filter((g) => g.spacing === 70).length, 2);
  passed('equalSpacing');

  const damage = clean
    .replace('x="230" y="183"', 'x="230" y="' + (183 - i * 0.8) + '"')
    .replace('x="303" y="225"', 'x="303" y="' + (225 - i * 0.8) + '"')
    .replace(/fill="#\w+">编辑初审/, 'fill="' + color + '">编辑初审');
  const issues = inspectVisual(damage).report.issues;
  const single = await repairVisual(damage, issues.find((t) => t.kind === 'contrast').key);
  assert.deepEqual(kinds(single.source), ['alignment']);
  passed('selectiveRepair');

  const huge = sample.replace('事实核查与终审确认', '这是超长标题'.repeat(i + 1));
  const result = await repairVisual(huge);
  assert.ok(kinds(result.source).includes('overflow'));
  assert.equal(group(huge, 'node-check').toString(), group(result.source, 'node-check').toString());
  passed('manualFallback');
}

// Independently measure ink outside the card by rendering with and without the edited label.
const render = (svg, zoom) =>
  new Resvg(svg, {
    fitTo: { mode: 'zoom', value: zoom },
    font: { defaultFontFamily: process.platform === 'darwin' ? 'PingFang SC' : 'sans-serif' },
  }).render();
const outside = (source, zoom) => {
  const original = render(source, zoom);
  const pixels = original.pixels,
    blank = render(source.replace('>事实核查与终审确认<', '><'), zoom).pixels;
  let changed = 0,
    outside = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels.readUInt32LE(i) === blank.readUInt32LE(i)) continue;
    changed++;
    const x = ((i / 4) % original.width) / zoom,
      y = Math.floor(i / 4 / original.width) / zoom;
    if (x < 424 || x >= 570 || y < 183 || y >= 255) outside++;
  }
  assert.ok(changed > 0);
  return outside;
};
const pixels = [1, 2].map((zoom) => ({
  zoom,
  before: outside(sample, zoom),
  after: outside(clean, zoom),
}));
for (const p of pixels) {
  assert.ok(p.before > 0);
  assert.equal(p.after, 0);
}
const report = {
  cases: counts,
  fixtures: Object.values(counts).reduce((a, b) => a + b, 0),
  outsideCard: pixels,
  issuesBefore: kinds(sample),
  issuesAfter: kinds(clean),
};
if (process.argv[2]) {
  const out = process.argv[2];
  await mkdir(out);
  for (const [name, value] of Object.entries({
    'before.svg': sample,
    'after.svg': clean,
    'wire-before.svg': badRoute,
    'wire-after.svg': (await repairVisual(badRoute)).source,
    'review.json': JSON.stringify(report, null, 2),
  }))
    await writeFile(join(out, name), value);
}
console.log(JSON.stringify(report, null, 2));
