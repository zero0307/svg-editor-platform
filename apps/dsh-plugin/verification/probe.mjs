// Independent acceptance driver loaded only into the disposable verification profile.
import assert from 'node:assert/strict';
import pathUtil from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
export const name = 'svg-acceptance-driver';
export const inject = ['tools', 'loader', 'agents', 'workingDirectory'];

export function apply(ctx) {
  setImmediate(async () => {
    try {
      await ctx.loader.await();
      const names = [
        'svg_artwork',
        'svg_check_flowchart',
        'svg_create_flowchart',
        'svg_edit_flowchart',
        'svg_inspect',
        'svg_layout_flowchart',
      ];
      const registered = () =>
        ctx.tools
          .schemas()
          .map((s) => s.name)
          .filter((n) => names.includes(n))
          .sort();
      if (process.env.SVG_CHECK_MODE === 'removed') {
        assert.deepEqual(registered(), []);
        await writeFile(
          process.env.SVG_CHECK_REPORT,
          JSON.stringify({ afterUninstall: registered() }),
        );
        process.exit(0);
      }
      assert.deepEqual(registered(), names);
      let callId = 0;
      async function call(name, args, expectError = false, agent) {
        const outcome = await ctx.tools.execute({
          agent,
          calls: [
            { type: 'tool-call', id: String(++callId), name, arguments: JSON.stringify(args) },
          ],
          signal: AbortSignal.timeout(10000),
        });
        const result = outcome.results[0].result;
        assert.equal(result.isError, expectError, JSON.stringify(result));
        if (!expectError && name === 'svg_inspect' && args.detail === 'summary') {
          const rendered = JSON.parse(result.content[0].text);
          assert.equal(rendered.nodeCount, result.value.graph.nodes.length);
          assert.equal(rendered.edgeCount, result.value.graph.edges.length);
          assert.ok(!('structure' in rendered));
          assert.ok(Array.isArray(result.value.structure));
        }
        return result.value;
      }
      const nodes = [
        { id: 'start', label: '开始 & 检查', x: 10, y: 12, width: 90, height: 40 },
        { id: 'end', label: '结束', x: 170, y: 90, width: 80, height: 40 },
      ];
      const path = '流程图 demo.svg';
      const chart = {
        path,
        width: 320,
        height: 160,
        nodes,
        edges: [{ id: 'link', from: 'start', to: 'end' }],
      };
      const created = await call('svg_create_flowchart', chart);
      assert.deepEqual(created, { path, nodes: 2, edges: 1 });
      const svg = await readFile(path, 'utf8');
      assert.match(svg, /开始 &amp; 检查/);
      await call('svg_create_flowchart', {
        path: 'presentation.svg',
        title: '发布',
        direction: 'down',
        nodes: [
          { id: 'a', label: '接收样本\nIngest' },
          { id: 'b', label: '导出报告\nExport' },
        ],
        edges: [{ id: 'ab', from: 'a', to: 'b' }],
      });
      const arranged = await call('svg_inspect', { path: 'presentation.svg' });
      assert.deepEqual(arranged.warnings, []);
      assert.equal(arranged.graph.nodes[0].label, '接收样本\nIngest');
      assert.equal(arranged.graph.edges[0].to, 'b');
      const artworkInfo = await call('svg_artwork', { path: 'artwork.svg', operation: 'inspect' });
      assert.equal(artworkInfo.selectableNodes, 7);
      const oneCard = await call('svg_artwork', {
        path: 'artwork.svg',
        operation: 'inspect',
        nodeId: 'node-fact-check',
      });
      assert.deepEqual(
        oneCard.nodes,
        artworkInfo.nodes.filter((n) => n.nodeId === 'node-fact-check'),
      );
      assert.deepEqual(oneCard.edges, []);
      const picked = artworkInfo.nodes.find((n) => n.nodeId === 'node-fact-check');
      const artEdit = await call('svg_artwork', {
        path: 'artwork.svg',
        output: 'artwork-edited.svg',
        operation: 'rename',
        nodeId: picked.nodeId,
        textIndex: picked.textIndex,
        originalText: picked.title,
        label: '事实复核',
      });
      assert.equal(artEdit.otherBytesUnchanged, true);
      assert.equal(
        await readFile('artwork-edited.svg', 'utf8'),
        (await readFile('artwork.svg', 'utf8')).replace('>事实核查</text>', '>事实复核</text>'),
      );
      const originalDense = await readFile('dense.svg', 'utf8');
      const dense = await call('svg_artwork', { operation: 'inspect', path: 'dense.svg' });
      assert.equal(dense.selectableEdges, 4);
      assert.equal(dense.nodes.filter((n) => n.title === '复核').length, 2);
      const [upper, , anonymous] = dense.edges;
      assert.equal(upper.edgeId, 'id:upper');
      const denseArgs = {
        operation: 'reconnect',
        path: 'dense.svg',
        output: 'dense-arc.svg',
        edgeId: upper.edgeId,
        originalGeometry: upper.originalGeometry,
        connectorStyle: 'arc',
      };
      await call('svg_artwork', denseArgs);
      const arc = await readFile('dense-arc.svg', 'utf8');
      assert.equal(arc.replace(/d="M 120 78 Q [^"]+ 430 78"/, 'd="M120 78H430"'), originalDense);
      await call('svg_artwork', {
        ...denseArgs,
        output: 'dense-redirect.svg',
        from: 'node-in-b',
        to: 'node-out-b',
      });
      const redirected = await call('svg_artwork', {
        operation: 'inspect',
        path: 'dense-redirect.svg',
      });
      const changed = redirected.edges.find((e) => e.edgeId === upper.edgeId);
      assert.deepEqual([changed.from, changed.to], ['node-in-b', 'node-out-b']);
      assert.equal(await readFile('dense.svg', 'utf8'), originalDense);
      await call('svg_artwork', { ...denseArgs, output: 'dense-between.svg', to: 'node-out-b' });
      const between = await readFile('dense-between.svg', 'utf8');
      const corridor = between.match(/<path id="upper" d="(M [^"]+ Q [^"]+)"/)[1];
      assert.equal(between.replace(corridor, 'M120 78H430'), originalDense);
      const [, a, , c, , b] = corridor.match(/-?[\d.]+/g).map(Number);
      const t = (a - c) / (a - 2 * c + b),
        heights = [a, b];
      if (t > 0 && t < 1) heights.push((1 - t) ** 2 * a + 2 * (1 - t) * t * c + t * t * b);
      assert.ok(Math.min(...heights) > 82 && Math.max(...heights) < 170);
      // Change the drawing between inspect and reconnect. Even matching positional
      // ids and path data must not authorize writing to a different revision.
      await writeFile('dense.svg', originalDense.replace('stroke="#007a82"', 'stroke="#008f92"'));
      await call(
        'svg_artwork',
        {
          ...denseArgs,
          output: 'stale.svg',
          edgeId: anonymous.edgeId,
          originalGeometry: anonymous.originalGeometry,
        },
        true,
      );
      await assert.rejects(readFile('stale.svg'), { code: 'ENOENT' });
      const inspected = await call('svg_inspect', { path });
      await call('svg_inspect', { path, detail: 'summary' });
      const localEdit = await call('svg_edit_flowchart', {
        path,
        output: '局部编辑.svg',
        operation: 'rename',
        nodeId: 'start',
        label: '已核对',
      });
      assert.equal(localEdit.verified, true);
      assert.equal(localEdit.diskReadBack.originalUnchanged, true);
      assert.equal(localEdit.diskReadBack.edges, 1);
      assert.equal(localEdit.unrelatedNodesMoved, 0);
      assert.match(await readFile(localEdit.preview, 'utf8'), /修改前/);
      const requirements = await call('svg_check_flowchart', {
        path: localEdit.path,
        visual: true,
        labels: [{ label: '已核对', minimum: 1 }],
        connections: [{ from: 'start', to: 'end' }],
      });
      assert.equal(requirements.status, 'passed');
      assert.equal(requirements.visual.nodes, 2);
      assert.ok(Array.isArray(requirements.visual.issues));
      const inserted = await call('svg_edit_flowchart', {
        path,
        operation: 'insert',
        output: 'inserted.svg',
        edgeId: 'link',
        nodeId: 'review',
        styleFrom: 'end',
        label: '复核',
        x: 202,
        y: 14,
        width: 84,
        height: 40,
      });
      assert.equal(inserted.styleFrom, 'end');
      assert.equal(inserted.diskReadBack.nodes, 3);
      assert.equal(inserted.diskReadBack.edges, 2);
      const missing = await call('svg_check_flowchart', {
        path: localEdit.path,
        requiredNodes: ['missing'],
      });
      assert.equal(missing.status, 'failed');
      const forkFile = '具名端口.svg';
      await call('svg_create_flowchart', {
        path: forkFile,
        width: 600,
        height: 250,
        nodes: [
          { id: 'src', label: '来源', x: 30, y: 60, width: 100, height: 80 },
          { id: 'dst', label: '目标', x: 350, y: 60, width: 160, height: 80 },
        ],
        edges: [{ id: 'fork', from: 'src', to: 'dst', inputs: ['K', 'V'] }],
      });
      const completeFork = await readFile(forkFile, 'utf8');
      const brokenFork = completeFork.replace(/<line [^>]*data-dsh-part="arrow"[^>]*\/>/, '');
      assert.notEqual(completeFork, brokenFork);
      await writeFile('坏箭头.svg', brokenFork);
      const damage = await call('svg_check_flowchart', {
        path: '坏箭头.svg',
        markPath: '标记.svg',
        connections: [{ from: 'src', to: 'dst', inputs: ['K', 'V'] }],
      });
      assert.equal(damage.status, 'failed');
      assert.match(damage.problems.join(' '), /incomplete arrow: K/);
      assert.equal(damage.locations.length, 1);
      assert.match(await readFile(damage.marked, 'utf8'), /stroke="#b31936"/);

      assert.deepEqual(inspected.counts, { line: 3, g: 3, rect: 2, text: 2 });
      assert.deepEqual(inspected.graph.edges, chart.edges);
      assert.equal(inspected.width, 320);
      assert.equal(inspected.height, 160);
      assert.equal(inspected.structure.find((n) => n.id === 'start-label').text, '开始 & 检查');
      assert.equal(inspected.structure.find((n) => n.id === 'start-label').parent, 'start');
      await call(
        'svg_create_flowchart',
        { ...chart, edges: [{ id: 'bad', from: 'start', to: 'missing' }] },
        true,
      );
      await call('svg_create_flowchart', { ...chart, width: 'invalid' }, true);
      await call('svg_create_flowchart', chart, true);
      assert.equal(await readFile(path, 'utf8'), svg);
      await call('svg_inspect', { path: 'missing.svg' }, true);
      await writeFile(
        'unnamed.svg',
        '<svg xmlns="http://www.w3.org/2000/svg"><rect width="5" height="2"/></svg>',
      );
      const recovered = await call('svg_inspect', { path: 'unnamed.svg' });
      assert.equal(recovered.structure.length, 1);
      assert.equal(recovered.warnings.length, 1);
      const legacy = await call('svg_inspect', { path: 'legacy.svg' });
      assert.deepEqual(legacy.graph.edges, [
        { id: 'start-process', from: 'start', to: 'process' },
        { id: 'process-done', from: 'process', to: 'done' },
      ]);
      assert.deepEqual(legacy.graph.inferredEdges, ['start-process', 'process-done']);
      assert.deepEqual(legacy.graph.unresolvedEdges, []);
      assert.deepEqual(legacy.warnings, []);
      const directed = await call('svg_inspect', { path: 'directed.svg' });
      assert.deepEqual(directed.graph.edges, [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'c' },
        { id: 'e3', from: 'a', to: 'c' },
      ]);
      assert.deepEqual(
        [directed.warnings, directed.graph.inferredEdges, directed.graph.unresolvedEdges],
        [[], [], []],
      );
      const second = { ...chart, path: 'second.svg', nodes: [nodes[1]], edges: [] };
      const [, firstAgain] = await Promise.all([
        call('svg_create_flowchart', second),
        call('svg_inspect', { path }),
      ]);
      const secondView = await call('svg_inspect', { path: second.path });
      assert.equal(firstAgain.structure.length, 10);
      assert.equal(secondView.structure.length, 3);
      const directory = 'agent-workspace';
      await mkdir(directory);
      const handle = await ctx.agents.create({
        sessionId: 'svg-demo',
        meta: { cwd: process.cwd() },
      });
      await ctx.workingDirectory.set(handle.agent, pathUtil.resolve(directory));
      const inSession = (name, args, expectError = false) =>
        call(name, args, expectError, handle.agent);
      const input = JSON.parse(await readFile(process.env.SVG_DEMO_INPUT, 'utf8'));
      const graph = {
        nodes: input.nodes.map(({ id, label }) => ({ id, label })),
        edges: input.edges,
      };
      await inSession(
        'svg_layout_flowchart',
        {
          nodes: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ],
          edges: [
            { id: 'ab', from: 'a', to: 'b' },
            { id: 'ba', from: 'b', to: 'a' },
          ],
        },
        true,
      );
      const automatic = await inSession('svg_layout_flowchart', graph);
      // An explicitly positioned architecture diagram uses its supplied positions for publication.
      const oneCall =
        input.direction || input.format || process.env.SVG_DEMO_THEME === 'presentation';
      const layout = input.width === undefined && !oneCall ? { ...input, ...automatic } : input;
      assert.deepEqual(layout.edges, graph.edges);
      assert.deepEqual(
        layout.nodes.map(({ id, label }) => ({ id, label })),
        graph.nodes,
      );
      const demoPath = 'demo.svg';
      const demoCreated = await inSession('svg_create_flowchart', {
        ...layout,
        path: demoPath,
        theme: process.env.SVG_DEMO_THEME,
      });
      const demoView = await inSession('svg_inspect', { path: demoPath });
      const count = graph.nodes.length;
      assert.deepEqual(demoCreated, { path: demoPath, nodes: count, edges: graph.edges.length });
      if (layout.width !== undefined)
        assert.deepEqual([demoView.width, demoView.height], [layout.width, layout.height]);
      else assert.ok(demoView.width > 0 && demoView.height > 0);
      assert.deepEqual(demoView.warnings, []);
      assert.deepEqual(demoView.graph, {
        nodes: graph.nodes,
        edges: graph.edges,
        unresolvedEdges: [],
        inferredEdges: [],
      });
      for (const { id, shape } of layout.nodes) {
        const oval = shape === 'ellipse';
        const body = demoView.structure.find(
          (item) => item.id === id + (oval ? '-ellipse' : '-rect'),
        );
        assert.equal(body?.type, oval ? 'ellipse' : 'rect');
        assert.equal(body.parent, id);
      }
      assert.ok(demoView.counts.text >= count);
      for (const { id } of graph.nodes) {
        const first = demoView.structure.find((s) => s.id === id + '-label');
        assert.equal(first?.type, 'text');
        assert.equal(first.parent, id);
      }
      const otherTheme = process.env.SVG_DEMO_THEME === 'studio' ? 'print' : 'studio';
      const alternate = 'alternate.svg';
      await inSession('svg_create_flowchart', { ...layout, path: alternate, theme: otherTheme });
      const other = await inSession('svg_inspect', { path: alternate });
      assert.deepEqual(other.graph, demoView.graph);
      assert.deepEqual(other.warnings, []);
      const output = (name) => readFile(pathUtil.join(directory, name), 'utf8');
      assert.notEqual(await output(alternate), await output(demoPath));
      const bypass = {
        nodes: ['A', 'B', 'C'].map((id) => ({ id, label: id })),
        edges: [
          { id: 'e1', from: 'A', to: 'B' },
          { id: 'e2', from: 'B', to: 'C' },
          { id: 'e3', from: 'A', to: 'C' },
        ],
      };
      const positions = await inSession('svg_layout_flowchart', bypass);
      const directionChecks = [];
      for (const reversed of [false, true]) {
        const routePath = reversed ? 'reverse.svg' : 'bypass.svg';
        const desired = positions.edges.map((e) =>
          reversed && e.id === 'e3' ? { ...e, from: e.to, to: e.from } : e,
        );
        await inSession('svg_create_flowchart', { ...positions, path: routePath, edges: desired });
        const readback = await inSession('svg_inspect', { path: routePath });
        assert.deepEqual(readback.graph.edges, desired);
        directionChecks.push({
          path: routePath,
          edge: readback.graph.edges.find((e) => e.id === 'e3'),
          warnings: readback.warnings,
        });
        assert.deepEqual(readback.graph.unresolvedEdges, []);
        assert.deepEqual(readback.warnings, []);
        assert.ok(
          readback.structure.filter((s) => s.parent === 'e3' && s.type === 'line').length >= 5,
        );
      }
      await handle.dispose();
      const entries = [...ctx.loader.entries()];
      const entry = entries.find((e) => e.options.name === 'dsh-svg-editor');
      assert.ok(
        entry?.fiber,
        'Installed plugin fiber missing: ' + entries.map((e) => e.options.name).join(','),
      );
      await entry.fiber.dispose();
      await ctx.loader.await();
      assert.deepEqual(registered(), []);
      await writeFile(
        process.env.SVG_CHECK_REPORT,
        JSON.stringify({
          demo: {
            directory,
            theme: process.env.SVG_DEMO_THEME,
            graph,
            layout,
            created: demoCreated,
            inspected: demoView,
          },
          created,
          inspected,
          directionChecks,
          denseSelection: {
            edges: dense.selectableEdges,
            redirected: [changed.from, changed.to],
            staleOutputAbsent: true,
            arcBetweenBands: {
              d: corridor,
              minY: Math.min(...heights),
              maxY: Math.max(...heights),
            },
          },
          legacyGraph: legacy.graph,
          priorDirectedGraph: directed.graph,
          recoveryWarnings: recovered.warnings,
          independentElementCounts: [firstAgain.structure.length, secondView.structure.length],
          checkedFailures: ['missing endpoint', 'schema', 'existing output', 'missing input'],
          afterLiveUnload: registered(),
        }),
      );
      process.exit(0);
    } catch (error) {
      console.error(error);
      process.exit(1);
    }
  });
}
