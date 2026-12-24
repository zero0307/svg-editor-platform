import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { editNode } from '../src/directEdit.js';
import { parseSvg, nativeGraph } from '../src/chartDocument.js';
import { artworkTargets } from '../src/artworkTargets.js';
import { edgeTargets } from '../src/edgeTargets.js';
import { artwork } from '../src/artwork.js';
import { inspectionText } from '../src/inspectionText.js';
import { fixture } from './fixture.js';

const example = (name: string) =>
  readFile(new URL('../../../../doc/evidence/dsh/' + name + '.svg', import.meta.url), 'utf8');
const dense = () => readFile(new URL('../../demo/dense-connectors.svg', import.meta.url), 'utf8');
function element(source: string, id: string) {
  return parseSvg(source).ownerDocument!.getElementById(id)!;
}
test('focusing artwork keeps the guard and exact totals; missing IDs never return the entire inventory', async () => {
  const input = await dense();
  const files = { read: async () => input, write: async () => assert.fail('read only') };
  const req = { operation: 'inspect' as const, path: 'in.svg' };
  const all = await artwork(files, req),
    one = await artwork(files, { ...req, edgeId: 'id:upper' });
  assert.ok('edges' in one && 'edges' in all);
  assert.equal(one.selectableEdges, 4);
  assert.deepEqual(one.edges, [all.edges[0]]);
  assert.deepEqual(one.nodes, []);
  await assert.rejects(artwork(files, { ...req, nodeId: 'missing' }), /not found/);
  await assert.rejects(
    artwork(files, { ...req, nodeId: 'node-in-a', edgeId: 'id:upper' }),
    /Choose one/,
  );
});
test('large-chart model projection retains graph, warnings and edits; full inventory remains available', async () => {
  const { files, tools } = fixture();
  files.set('big.svg', await example('local-edits/before'));
  const result = await tools.inspect('big.svg');
  const compact = JSON.parse(inspectionText(result));
  assert.equal(compact.structureOmitted, result.structure.length);
  assert.deepEqual(compact.graph, result.graph);
  assert.equal(inspectionText(result, 'full'), JSON.stringify(result));
  const summary = JSON.parse(inspectionText(result, 'summary'));
  assert.equal(summary.nodeCount, result.graph.nodes.length);
  assert.deepEqual(summary.availableEdits, result.availableEdits);
  assert.deepEqual(summary.warnings, result.warnings);
  assert.deepEqual(summary.unresolvedEdges, result.graph.unresolvedEdges);
  assert.ok(!('structure' in summary) && !('graph' in summary));
});
test('movement refuses overlap, off-canvas bounds, unbound connectors and geometry under transformations', async () => {
  const source = await dense();
  const bounds = { x: 28, y: 52, width: 100, height: 60 };
  for (const patch of [{ x: 400 }, { y: -100 }, { height: 1 }, { width: NaN }]) {
    await assert.rejects(
      editNode(source, 'node-in-a', { bounds: { ...bounds, ...patch } }),
      RangeError,
    );
  }
  for (const other of [
    source.replace('marker-end', 'data-end'),
    source.replace('id="node-in-a"', 'id="node-in-a" transform="scale(1)"'),
  ]) {
    await assert.rejects(editNode(other, 'node-in-a', { bounds }), RangeError);
  }
  await assert.rejects(editNode(source, 'node-in-a', { fill: 'url(bad)' }));
  await assert.rejects(editNode(source, 'node-in-a', { label: '\u0000' }));
});
test('unrelated connectors are obstacles and verified geometry is mandatory', async () => {
  const original = await example('presentation/cross-attention');
  await assert.rejects(
    editNode(original, 'decoder', { bounds: { x: 390, y: 188, width: 27, height: 24 } }),
    /cover preserved edge/,
  );
  const damaged = original.replace('x2="436"', 'x2="423"');
  await assert.rejects(
    editNode(damaged, 'context', { bounds: { x: 450, y: 160, width: 120, height: 64 } }),
    /unresolved/,
  );
});

for (const i of [1, 2, 3, 4, 5]) {
  const native = () => example('presentation/cross-attention');
  const title = '复核 <&> ' + i;
  test('native title with preserved second line ' + i, async () => {
    const { files, tools } = fixture();
    await tools.createFlowchart({
      path: 'test.svg',
      width: 400,
      height: 180,
      nodes: [{ id: 'test', label: '原名\n第二行', x: 20, y: 30, width: 145, height: 80 }],
      edges: [],
    });
    const changed = await editNode(files.get('test.svg')!, 'test', { label: title });
    assert.equal((await nativeGraph(changed)).graph.nodes[0]!.label, title + '\n第二行');
  });
  test('native color only ' + i, async () => {
    const source = await native();
    const fill = '#128ab' + i;
    const next = await editNode(source, 'cross', { fill });
    assert.equal(next, source.replace('#DBF3EF', fill));
  });
  for (const op of ['move', 'resize', 'fork'] as const) {
    test('native ' + op + ' ' + i, async () => {
      const source = await native();
      const bounds =
        op === 'fork'
          ? { x: 236 + i * 2, y: 145, width: 136, height: 108 }
          : {
              x: 436,
              y: 173 + (op === 'move' ? i * 3 : 0),
              width: 136 + (op === 'resize' ? i * 3 : 0),
              height: 52,
            };
      const target = op === 'fork' ? 'cross' : 'context';
      const next = await editNode(source, target, { bounds });
      const body = element(next, target + '-rect');
      for (const [field, value] of Object.entries(bounds))
        assert.equal(Number(body.getAttribute(field)), value);
      assert.deepEqual(await nativeGraph(next), await nativeGraph(source));
      assert.equal(element(next, 'decoder').toString(), element(source, 'decoder').toString());
    });
  }
  test('illustrated SVG exact title bytes ' + i, async () => {
    const source = await example('presentation/trials/review-without');
    const next = await editNode(source, 'node-fact-check', { label: title });
    assert.equal(next, source.replace('>事实核查</text>', '>复核 &lt;&amp;&gt; ' + i + '</text>'));
  });
  test('duplicate titles and gradient preservation ' + i, async () => {
    const source = (await dense()).replace('#dce9d9', 'url(#tint)');
    const next = await editNode(source, 'node-out-b', { label: title });
    assert.equal(
      next,
      source.replace(
        '>复核</text></g>\n</svg>',
        '>复核 &lt;&amp;&gt; ' + i + '</text></g>\n</svg>',
      ),
    );
  });
  test('artwork fill without rewriting unrelated bytes ' + i, async () => {
    const source = await dense();
    const fill = '#ecc12' + i;
    assert.equal(await editNode(source, 'node-in-a', { fill }), source.replace('#d8e8ed', fill));
  });
  for (const op of ['move', 'resize']) {
    test('artwork ' + op + ' and parallel routes ' + i, async () => {
      const source = await dense();
      const bounds = {
        x: 10 + (op === 'move' ? i : 0),
        y: 56,
        width: 110 + (op === 'resize' ? i * 3 : 0),
        height: 48,
      };
      const next = await editNode(source, 'node-in-a', { bounds });
      const routes = (raw: string) => {
        const root = parseSvg(raw);
        return edgeTargets(root, artworkTargets(root));
      };
      const data = routes(next);
      assert.deepEqual(
        data.map((e) => [e.from, e.to]),
        routes(source).map((e) => [e.from, e.to]),
      );
      assert.notEqual(data[0]!.originalGeometry, data[1]!.originalGeometry);
      assert.equal(element(next, 'node-in-b').toString(), element(source, 'node-in-b').toString());
      assert.equal(
        Number(element(next, 'node-in-a').getElementsByTagName('text')[0]!.getAttribute('x')),
        bounds.x + bounds.width / 2,
      );
    });
  }
}
