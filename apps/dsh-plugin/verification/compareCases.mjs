import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { parseSvg, nativeGraph, elements, memorySession } from '../dist/src/chartDocument.js';
import { SvgTools } from '../dist/src/SvgTools.js';
import { inspectionText } from '../dist/src/inspectionText.js';
import { editNode } from '../dist/src/directEdit.js';
import { prepareNativeEdit } from '../dist/src/nativeEditCandidate.js';
import { artworkTargets } from '../dist/src/artworkTargets.js';
import { edgeTargets } from '../dist/src/edgeTargets.js';
import { reconnectArtwork } from '../dist/src/artworkReconnect.js';
import { connectorSegments } from '../dist/src/connectorSegments.js';
import { crossingCount } from '../dist/src/connectorCrossings.js';

const sample = (name) =>
  readFile(new URL('../../../doc/evidence/dsh/' + name + '.svg', import.meta.url), 'utf8');
const [big, small, illustrated, dense, ports] = await Promise.all([
  sample('presentation/Transformer'),
  sample('presentation/cross-attention'),
  sample('presentation/trials/review-without'),
  readFile(new URL('../demo/dense-connectors.svg', import.meta.url), 'utf8'),
  sample('local-edits/before'),
]);

export async function responseBytes() {
  const result = {};
  for (const [file, source] of Object.entries({ Transformer: big, ports, cross: small })) {
    const value = await new SvgTools(memorySession(source).session).inspect('input.svg');
    const size = (mode) => Buffer.byteLength(inspectionText(value, mode));
    result[file] = { full: size('full'), auto: size(), summary: size('summary') };
  }
  return result;
}

// Grade XML, ignoring indentation, quote style and attribute order. Only the properties
// explicitly named by each task may differ. Never compare with a plugin-produced file.
function signature(node) {
  if (node.nodeType !== 1)
    return node.nodeType === 3 && !node.nodeValue.trim() && node.parentNode.localName !== 'text'
      ? undefined
      : [node.nodeType, node.nodeValue];
  return [
    node.tagName,
    Array.from(node.attributes, (a) => [a.name, a.value]).sort(),
    Array.from(node.childNodes, signature).filter(Boolean),
  ];
}
function get(root, id) {
  const matches = elements(root).filter((e) => e.getAttribute('id') === id);
  if (matches.length !== 1) throw new Error('Missing or duplicate ' + id);
  return matches[0];
}
function task(key, source, instruction, positive, check) {
  return {
    key,
    source,
    prompt:
      '编辑当前目录的 input.svg，保留原文件，另存为 result.svg。' +
      instruction +
      ' 保持其余元素、ID、布局和样式不变，读回核实，简短报告。',
    positive,
    async grade(raw) {
      const before = parseSvg(source),
        after = parseSvg(raw);
      const changed = await check(before, after, raw);
      return { changed, preserved: isDeepStrictEqual(signature(before), signature(after)) };
    },
  };
}
function single(key, source, instruction, id, change, part, field) {
  const attr = change.fill ? 'fill' : null,
    value = change.fill ?? change.label;
  return task(
    key,
    source,
    instruction,
    () => editNode(source, id, change),
    (before, after) => {
      const target = (root) =>
        field ? get(root, field) : get(root, id).getElementsByTagName(part)[0];
      const orig = target(before),
        now = target(after);
      if (attr) {
        const actual = now.getAttribute(attr);
        now.setAttribute(attr, orig.getAttribute(attr));
        return actual?.toLowerCase() === value;
      }
      const actual = now.textContent;
      if (now.childNodes.length !== 1 || now.firstChild.nodeType !== 3) return false;
      now.textContent = orig.textContent;
      return actual === value;
    },
  );
}
function routes(root) {
  return edgeTargets(root, artworkTargets(root));
}
function checkRoutes(before, after, reroute) {
  const edges = routes(after);
  const top = edges.find((e) => e.id === 'id:upper'),
    bottom = edges.find((e) => e.id === 'id:lower');
  if (!top || !bottom) return false;
  const spans = connectorSegments([top]),
    others = connectorSegments(edges.filter((e) => e !== top));
  if (
    !spans.length ||
    spans.some(
      ({ start, end }) =>
        crossingCount(start, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, end, others) >
        0,
    )
  )
    return false;
  for (const id of reroute ? ['upper'] : ['upper', 'lower']) {
    get(after, id).setAttribute('d', get(before, id).getAttribute('d'));
  }
  return (
    edges.length === 4 &&
    top?.from === 'node-in-a' &&
    top.to === (reroute ? 'node-out-b' : 'node-out-a') &&
    bottom?.from === 'node-in-a' &&
    bottom.to === 'node-out-a' &&
    top.originalGeometry !== bottom.originalGeometry
  );
}
function reposition(key, instruction, x, width) {
  return task(
    key,
    dense,
    instruction,
    () => editNode(dense, 'node-in-a', { bounds: { x, y: 56, width, height: 48 } }),
    (before, after) => {
      const connected = checkRoutes(before, after, false);
      const group = get(before, 'node-in-a');
      const rect = group.getElementsByTagName('rect')[0],
        label = group.getElementsByTagName('text')[0];
      rect.setAttribute('x', String(x));
      rect.setAttribute('width', String(width));
      label.setAttribute('x', String(x + width / 2));
      return connected && isDeepStrictEqual(signature(group), signature(get(after, 'node-in-a')));
    },
  );
}
const wire = task(
  'wire',
  dense,
  '让上方绿色连线 upper 从 node-in-a 改接到下方同名节点 node-out-b，用弧线，保留箭头，避开其他三条线。',
  () => {
    const root = parseSvg(dense),
      edges = routes(root);
    return reconnectArtwork(
      dense,
      root,
      edges[0],
      artworkTargets(root),
      edges,
      'node-in-a',
      'node-out-b',
      'arc',
    ).source;
  },
  (before, after) => {
    const curved = /[CQAST]/i.test(get(after, 'upper').getAttribute('d'));
    return checkRoutes(before, after, true) && curved;
  },
);
const fork = task(
  'fork',
  ports,
  '将 e_out 到 d_cross 的 K 和 V 两个中间框及四条旧连线替换为一条共用主干和两个标有 K、V 的箭头，保留原生流程图语义及 Q 路径。',
  async () =>
    (
      await prepareNativeEdit(ports, {
        operation: 'merge_inputs',
        from: 'e_out',
        to: 'd_cross',
        inputs: ['K', 'V'],
      })
    ).after,
  async (before, after, raw) => {
    const { graph, warnings } = await nativeGraph(raw);
    const shared = graph.edges.find(
      (e) =>
        e.from === 'e_out' && e.to === 'd_cross' && e.inputs?.slice().sort().join(',') === 'K,V',
    );
    for (const id of ['e_out_k', 'e_out_v', 'e_k_cross', 'e_v_cross', 'd_k_enc', 'd_v_enc'])
      before.removeChild(get(before, id));
    if (shared) after.removeChild(get(after, shared.id));
    return !!shared && !warnings.length && !graph.unresolvedEdges.length;
  },
);

export const cases = [
  single(
    'duplicate',
    big,
    '将编码器最后一个 Add & Norm 框 enc-norm2 的标题改为「输出归一化」。',
    'enc-norm2',
    { label: '输出归一化' },
    null,
    'enc-norm2-label',
  ),
  single(
    'subtitle',
    big,
    '只将 dec-cross 的第一行改为「跨序列注意力」，保留英文副标题。',
    'dec-cross',
    { label: '跨序列注意力' },
    null,
    'dec-cross-label',
  ),
  single(
    'escaping',
    small,
    '把 context 标题改为「Q & KV」。',
    'context',
    { label: 'Q & KV' },
    null,
    'context-label',
  ),
  single(
    'illustration',
    illustrated,
    '只将 node-fact-check 的可见标题改为「事实复核」，保留图标和描述。',
    'node-fact-check',
    { label: '事实复核' },
    'text',
  ),
  single(
    'position',
    dense,
    '把下方的「复核」标题改为「复核完成」，保留上方同名节点。',
    'node-out-b',
    { label: '复核完成' },
    'text',
  ),
  single(
    'fill',
    small,
    '只把 cross 框的底色改成 #c9e8ff，保留色条与边线。',
    'cross',
    { fill: '#c9e8ff' },
    'rect',
  ),
  reposition('move', '输入 A 卡片及文字一起向右平移 12，保持两条连线分开且贴合卡片。', 22, 110),
  reposition(
    'resize',
    '输入 A 卡片左上角固定，宽度改为 134，文字居中，两条连线分开且贴合卡片。',
    10,
    134,
  ),
  wire,
  fork,
];
