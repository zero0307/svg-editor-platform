import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { snapBounds } from '../src/alignNodes.js';
import { inspectVisual } from '../src/visualCheck.js';
import { repairVisual } from '../src/visualRepair.js';
import { editNode } from '../src/directEdit.js';
import { artwork } from '../src/artwork.js';
import { nativeGraph, parseSvg } from '../src/chartDocument.js';
import { prepareNativeEdit } from '../src/nativeEditCandidate.js';
import { stylePreview } from '../src/stylePreview.js';
import { fixture } from './fixture.js';
import { insertArtwork } from '../src/insertArtwork.js';

const example = (name: string) =>
  readFile(new URL('../../../../doc/evidence/dsh/' + name + '.svg', import.meta.url), 'utf8');
const demo = () => readFile(new URL('../../demo/visual-review.svg', import.meta.url), 'utf8');
const elem = (source: string, id: string) => parseSvg(source).ownerDocument!.getElementById(id)!;
const box = (x: number, y: number) => ({ x, y, width: 100, height: 40 });
const canvas = { x: -40, y: -10, width: 610, height: 380 };
const card = (id: string, x: number, y: number) =>
  '<g id="node-' +
  id +
  '"><rect x="' +
  x +
  '" y="' +
  y +
  '" width="100" height="40" fill="#FFFFFF"/><text x="' +
  (x + 50) +
  '" y="' +
  (y + 5 + 20) +
  '" text-anchor="middle" fill="#18392D" font-size="15">' +
  id +
  '</text></g>';
const svg = (content: string) =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-40 -10 610 380">' + content + '</svg>';
const edge = (path: string) =>
  '<defs><marker id="tip"><path d="M0 0L1 1"/></marker></defs><path id="arrow" marker-end="url(#tip)" d="' +
  path +
  '" stroke="#086b5c" fill="none"/>';
const keys = (source: string) =>
  inspectVisual(source)
    .report.issues.map((i) => i.kind)
    .sort();

test('snap to centers and equal gaps without accumulating drift', () => {
  const peers = [box(20, 30), box(420, 30)];
  const raw = box(222, 34);
  const snap = snapBounds(raw, peers, canvas, 5);
  assert.deepEqual(snap.box, box(220, 30));
  assert.deepEqual(snap.guides.map((g) => g.spacing).filter(Boolean), [100, 100]);
  assert.deepEqual(snapBounds(raw, peers, canvas, 0).box, raw);
  assert.deepEqual(snapBounds(raw, peers, canvas, 1).box, raw);
  assert.deepEqual(
    snapBounds(box(424, 32), [box(20, 30), box(220, 30)], canvas, 5).box,
    box(420, 30),
  );
});
test('edge and resize guides work with a negative origin and cannot introduce overlap', () => {
  const moved = snapBounds(box(-19, 100), [box(-22, 30)], canvas, 4);
  assert.equal(moved.box.x, -22);
  const resized = snapBounds({ ...box(20, 0), width: 96 }, [box(20, 70)], canvas, 4, true);
  assert.deepEqual(resized.box, box(20, 0));
  assert.equal(snapBounds(box(25, 50), [box(29, 130), box(126, 50)], canvas, 5).box.x, 25);
});
test('one finding, batch and no-op produce distinct, repeatable candidates', async () => {
  const before = await demo();
  assert.deepEqual(keys(before), ['alignment', 'contrast', 'overflow']);
  const key = inspectVisual(before).report.issues.find((i) => i.kind === 'contrast')!.key;
  const one = await repairVisual(before, key);
  assert.deepEqual(keys(one.source), ['alignment', 'overflow']);
  assert.equal(one.source.replace('#536F68', '#86b3a7'), before);
  assert.equal((await repairVisual(before, 'unknown')).source, before);
  const all = await repairVisual(before);
  assert.equal(all.resolved.length, 3);
  assert.deepEqual(keys(all.source), []);
  assert.equal((await repairVisual(all.source)).source, all.source);
  assert.equal((await repairVisual(one.source)).source, all.source);
  assert.equal(
    elem(all.source, 'node-publish').toString(),
    elem(before, 'node-publish').toString(),
  );
  assert.match(all.source, /事实核查与终审确认/);
});
test('moderate titles scale without touching neighbors, unreasonably long text is refused', async () => {
  const raw = svg(card('a', 30, 30) + card('b', 300, 30));
  const label = '校验信息与归档';
  const changed = await editNode(raw, 'node-a', { label });
  assert.equal(elem(changed, 'node-a').textContent, label);
  assert.ok(
    Number(elem(changed, 'node-a').getElementsByTagName('text')[0]!.getAttribute('font-size')) < 15,
  );
  assert.equal(elem(changed, 'node-b').toString(), elem(raw, 'node-b').toString());
  assert.deepEqual(keys(changed), []);
  await assert.rejects(editNode(raw, 'node-a', { label: '非常长的标题'.repeat(4) }), /超出/);
  let writes = 0;
  await assert.rejects(
    artwork(
      {
        read: async () => raw,
        write: async () => {
          writes++;
        },
      },
      {
        operation: 'rename',
        path: 'in.svg',
        output: 'out.svg',
        nodeId: 'node-a',
        originalText: 'a',
        textIndex: 1,
        label,
      },
    ),
    /超出/,
  );
  assert.equal(writes, 0);
});
test('local repair never invents an unreadable font for a very long label', async () => {
  const raw = svg(card('a', 30, 30).replace('>a<', '>这个框无法容纳整段说明文字<'));
  assert.deepEqual(keys(raw), ['overflow']);
  assert.equal((await repairVisual(raw)).source, raw);
});
test('overlap and outside are fixed by translation only', async () => {
  for (const [kind, before] of [
    ['overlap', svg(card('a', 100, 40) + card('b', 195, 40))],
    ['outside', svg(card('a', -46, 40))],
  ] as const) {
    assert.deepEqual(keys(before), [kind]);
    const result = await repairVisual(before);
    assert.deepEqual(keys(result.source), []);
    assert.equal(parseSvg(result.source).textContent, parseSvg(before).textContent);
  }
});
test('no candidate accepted when the canvas is full', async () => {
  const raw = svg(card('a', 0, 0) + card('b', 0, 0)).replace('-40 -10 610 380', '0 0 100 40');
  assert.equal((await repairVisual(raw)).source, raw);
});
test('route around a card, retaining endpoint IDs and marker', async () => {
  const raw = svg(
    edge('M110 100H450') + card('a', 10, 80) + card('b', 450, 80) + card('block', 235, 80),
  );
  assert.deepEqual(keys(raw), ['obstruction']);
  const fixed = await repairVisual(raw);
  assert.deepEqual(keys(fixed.source), []);
  assert.match(fixed.source, /marker-end="url\(#tip\)"/);
  const wire = inspectVisual(fixed.source).edges[0]!;
  assert.deepEqual([wire.from, wire.to], ['node-a', 'node-b']);
});
test('crossed marketplace trial is repaired without altering other XML', async () => {
  const raw = await example('market-0.14.2/wire-natural');
  assert.deepEqual(keys(raw), ['crossing']);
  const fixed = await repairVisual(raw);
  assert.deepEqual(keys(fixed.source), []);
  const omit = (s: string) => s.replace(/id="upper" d="[^"]+"/, '');
  assert.equal(omit(fixed.source), omit(raw));
});
test('recognize protected styles and ambiguous endpoints without blindly moving geometry', async () => {
  const raw = await example('presentation/trials/ports-artwork-design');
  assert.ok(inspectVisual(raw).report.notes.length);
  assert.equal((await repairVisual(raw)).source, raw);
  const unknown = svg(
    edge('M0 100H450') + card('a', 10, 80) + card('b', 450, 80) + card('block', 235, 80),
  );
  assert.equal((await repairVisual(unknown)).source, unknown);
});
test('insertion adopts a template after recoloring and keeps the original route semantics', async () => {
  const raw = stylePreview(await example('presentation/cross-attention'), 'night').source;
  const req = {
    operation: 'insert' as const,
    path: 'a.svg',
    output: 'b.svg',
    edgeId: 'out',
    label: '整合',
    nodeId: 'merge',
  };
  const { after, details } = await prepareNativeEdit(raw, req);
  assert.equal(details.styleFrom, 'cross');
  for (const k of ['fill', 'rx', 'stroke', 'stroke-width', 'height', 'width'])
    assert.equal(
      elem(after, 'merge-rect').getAttribute(k),
      elem(raw, 'cross-rect').getAttribute(k),
    );
  assert.equal(
    elem(after, 'merge-accent').getAttribute('fill'),
    elem(raw, 'cross-accent').getAttribute('fill'),
  );
  for (const k of ['font-family', 'font-size', 'font-weight', 'fill'])
    assert.equal(
      elem(after, 'merge-label').getAttribute(k),
      elem(raw, 'cross-label').getAttribute(k),
    );
  const { graph } = await nativeGraph(after);
  assert.equal(graph.edges.length, 4);
  assert.ok(graph.edges.some((e) => e.from === 'cross' && e.to === 'merge'));
  assert.ok(graph.edges.some((e) => e.to === 'context' && e.from === 'merge'));
  assert.deepEqual(graph.unresolvedEdges, []);
  assert.deepEqual(keys(after), []);
  const explicit = await prepareNativeEdit(raw, { ...req, styleFrom: 'decoder', width: 129 });
  assert.equal(elem(explicit.after, 'merge-rect').getAttribute('width'), '129');
  assert.equal(
    elem(explicit.after, 'merge-rect').getAttribute('fill'),
    elem(raw, 'decoder-rect').getAttribute('fill'),
  );
  await assert.rejects(prepareNativeEdit(raw, { ...req, styleFrom: 'bad' }), /template/);
});
test('native insertion respects explicit size, existing dashes and IDs', async () => {
  const { files, tools } = fixture();
  await tools.createFlowchart({
    path: 'a.svg',
    width: 640,
    height: 320,
    nodes: [
      { id: 'a', label: '开始', x: 20, y: 100, width: 100, height: 50 },
      { id: 'b', label: '结束', x: 520, y: 100, width: 100, height: 50 },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }],
  });
  const raw = files
    .get('a.svg')!
    .replace('data-dsh-part="route"', 'data-dsh-part="route" stroke-dasharray="4 2"');
  const result = await prepareNativeEdit(raw, {
    operation: 'insert',
    path: 'a.svg',
    output: 'b.svg',
    edgeId: 'ab',
    label: '复核',
    nodeId: 'review',
  });
  assert.equal(elem(result.after, 'review-rect').getAttribute('x'), '270');
  for (const id of ['a--review', 'ab'])
    assert.equal(
      elem(result.after, id).getElementsByTagName('line')[0]!.getAttribute('stroke-dasharray'),
      '4 2',
    );
});
test('existing native charts have no reported geometric defects or needless rewrites', async () => {
  for (const file of [
    'presentation/Transformer',
    'presentation/cross-attention',
    'presentation/editorial',
    'local-edits/before',
  ]) {
    const raw = await example(file);
    assert.deepEqual(keys(raw), []);
    assert.equal((await repairVisual(raw)).source, raw);
  }
});
test('a free card can reuse local gradient, shadow, typography and marker without cloning arbitrary attributes', async () => {
  const raw = (await readFile(new URL('../../demo/dense-connectors.svg', import.meta.url), 'utf8'))
    .replace(
      '<defs>',
      '<defs><linearGradient id="tint"><stop stop-color="#def"/></linearGradient><filter id="soft"><feDropShadow dx="0" dy="2" stdDeviation="2"/></filter>',
    )
    .replace(
      'fill="#d8e8ed"',
      'filter="url(#soft)" fill="url(#tint)" data-custom="keep on template only"',
    )
    .replace('x="65" y="85"', 'x="65" y="85" font-weight="700"');
  const { after } = insertArtwork(raw, 'id:upper', 'step-1', '质检');
  const group = elem(after, 'step-1');
  const shape = group.getElementsByTagName('rect')[0]!;
  assert.equal(shape.getAttribute('fill'), 'url(#tint)');
  assert.equal(shape.getAttribute('filter'), 'url(#soft)');
  assert.equal(shape.hasAttribute('data-custom'), false);
  assert.equal(group.getElementsByTagName('text')[0]!.getAttribute('font-weight'), '700');
  assert.equal(elem(after, 'step-1-in').getAttribute('marker-end'), 'url(#tip)');
  assert.equal(elem(after, 'node-in-a').toString(), elem(raw, 'node-in-a').toString());
  const { edges } = inspectVisual(after);
  assert.ok(edges.some((e) => e.from === 'node-in-a' && e.to === 'step-1'));
  assert.ok(edges.some((e) => e.from === 'step-1' && e.to === 'node-out-a'));
  assert.throws(() => insertArtwork(raw, 'id:upper', 'step-1', '质检', 'bad'));
});
