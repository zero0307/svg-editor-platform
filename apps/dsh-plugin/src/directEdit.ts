import type { Element } from '@xmldom/xmldom';
import { artworkTargets } from './artworkTargets.js';
import { artworkBoxes } from './artworkEndpoints.js';
import { patchAttributes, patchGeometry, reconnectArtwork } from './artworkReconnect.js';
import { bodyOf, elements, parseSvg } from './chartDocument.js';
import { connectorSegments } from './connectorSegments.js';
import { edgeTargets } from './edgeTargets.js';
import { crosses, type Bounds } from './edgeRouting.js';
import { checkPlacement, shapeGeometry } from './editGeometry.js';
import { prepareNativeEdit } from './nativeEditCandidate.js';
import { replaceLeafText } from './renameLine.js';
import { fitArtwork } from './labelSpace.js';

type NodeChange = { bounds: Bounds } | { fill: string } | { label: string };

function reshapeArtwork(source: string, root: Element, id: string, bounds: Bounds) {
  const nodes = artworkTargets(root);
  const node = nodes.find((n) => n.id === id)!;
  const boxes = artworkBoxes(nodes);
  const old = boxes.find((n) => n.id === id);
  const edges = edgeTargets(root, nodes);
  const body = node.body;
  const children = elements(body.parentNode as Element);
  const texts = children.filter((e) => e.localName === 'text');
  // Only flat cards have a reliable local coordinate system. Refuse to detach
  // icons, transformed captions or unmarked lines from an illustrated group.
  if (
    !old ||
    boxes.length !== nodes.length ||
    children.some((e) => e !== body && !['text', 'title', 'desc'].includes(e.tagName)) ||
    texts.some(
      (t) =>
        t.hasAttribute('transform') ||
        ['x', 'y'].some((k) => !t.hasAttribute(k) || !Number.isFinite(Number(t.getAttribute(k)))),
    ) ||
    edges.some((e) => !e.reconnectable || !e.from || !e.to)
  )
    throw new RangeError('复杂分组、变换或端点不明确时，仅支持改字和填色。');
  const connectors = new Set(edges.map((e) => e.element));
  for (const part of elements(root)) {
    if (!['path', 'line', 'polyline'].includes(part.tagName) || connectors.has(part)) continue;
    let owner = part.parentNode as Element;
    while (owner && owner !== root && !['defs', 'marker'].includes(owner.tagName))
      owner = owner.parentNode as Element;
    if (owner === root) throw new RangeError('图中有无法识别的线段，移动可能使连线脱离。');
  }
  const [x, y, width, height] = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number) ?? [0, 0, Number(root.getAttribute('width')), Number(root.getAttribute('height'))];
  if (
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    ![x, y, width, height].every(Number.isFinite)
  )
    throw new RangeError('画布边界无效。');
  checkPlacement(
    bounds,
    { x, y, width, height },
    boxes.filter((b) => b.id !== id),
  );
  const touches = (e: (typeof edges)[number]) => e.from === id || e.to === id;
  if (
    connectorSegments(edges.filter((e) => !touches(e))).some((s) =>
      crosses(s.start, s.end, bounds, 2),
    )
  )
    throw new RangeError('节点会遮挡其他连线。');
  const patches = texts.map((el) => ({
    el,
    attrs: {
      x: String(bounds.x + ((Number(el.getAttribute('x')) - old.x) * bounds.width) / old.width),
      y: String(bounds.y + ((Number(el.getAttribute('y')) - old.y) * bounds.height) / old.height),
    },
  }));
  const updates = new Map<Element, Record<string, string>>(patches.map((p) => [p.el, p.attrs]));
  updates.set(body, shapeGeometry(body.tagName, bounds));
  source = patchAttributes(source, updates);
  for (const original of edges.filter(touches)) {
    const updated = parseSvg(source);
    const cards = artworkTargets(updated);
    const routes = edgeTargets(updated, cards);
    const edge = routes.find((e) => e.id === original.id);
    if (!edge) throw new RangeError('无法定位关联连线。');
    const parallel = edges.filter((e) => e.from === original.from && e.to === original.to);
    const fraction = (parallel.indexOf(original) + 1) / (parallel.length + 1);
    source = reconnectArtwork(
      source,
      updated,
      edge,
      cards,
      routes,
      original.from,
      original.to,
      undefined,
      fraction,
    ).source;
  }
  const result = parseSvg(source),
    routes = edgeTargets(result, artworkTargets(result));
  if (
    routes.length !== edges.length ||
    edges.some(
      (edge, i) =>
        edge.id !== routes[i]?.id || edge.from !== routes[i]?.from || edge.to !== routes[i]?.to,
    )
  )
    throw new RangeError('无法核对移动后的连线，请调整节点位置。');
  return source;
}

// Both the preview and Save As use this exact candidate. Never mount input XML as HTML.
export async function editNode(source: string, id: string, change: NodeChange): Promise<string> {
  const root = parseSvg(source);
  const group = elements(root).find((el) => el.tagName === 'g' && el.getAttribute('id') === id);
  if (!group) throw new RangeError('节点已变化，请重新选择。');
  const native = group.getAttribute('data-dsh-role') === 'node';
  const art = native ? undefined : artworkTargets(root).find((n) => n.id === id);
  const body = native ? bodyOf(group) : art?.body;
  if (!body) throw new RangeError('无法定位节点外框。');
  if ('fill' in change) {
    if (!/^#[0-9a-f]{6}$/i.test(change.fill)) throw new RangeError('请选择有效的颜色。');
    if (/(?:^|;)\s*fill\s*:/i.test(body.getAttribute('style') ?? ''))
      throw new RangeError('该节点通过内联样式设置颜色。');
    return patchGeometry(source, body, { fill: change.fill });
  }
  if (
    'label' in change &&
    (!change.label.trim() ||
      /[\r\n\u0000-\u0008\u000b\u000c\u000e-\u001f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(change.label))
  )
    throw new RangeError('请输入单行非空标题。');
  if (art) {
    if ('bounds' in change) {
      const after = reshapeArtwork(source, root, id, change.bounds);
      const prev = artworkBoxes([art])[0]!;
      return change.bounds.width < prev.width || change.bounds.height < prev.height
        ? fitArtwork(after, id)
        : after;
    }
    const row = art.rows[art.textIndex - 1]!;
    const content = row.element.textContent!;
    const after = replaceLeafText(
      source,
      row.element,
      content.slice(0, content.length - content.trimStart().length) +
        change.label +
        content.slice(content.trimEnd().length),
    );
    if (
      artworkTargets(parseSvg(after)).find((n) => n.id === id)?.rows[art.textIndex - 1]?.value !==
      change.label.trim()
    )
      throw new RangeError('无法核对新的标题。');
    return fitArtwork(after, id, art.textIndex - 1);
  }
  const request = { path: 'original.svg', output: 'preview.svg', nodeId: id };
  if ('bounds' in change)
    return (
      await prepareNativeEdit(source, { ...request, operation: 'reshape', bounds: change.bounds })
    ).after;
  return (await prepareNativeEdit(source, { ...request, operation: 'title', label: change.label }))
    .after;
}
