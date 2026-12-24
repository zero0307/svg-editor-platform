import type { Element } from '@xmldom/xmldom';
import { artworkTargets } from './artworkTargets.js';
import { artworkBoxes } from './artworkEndpoints.js';
import { elements, parseSvg, serialize } from './chartDocument.js';
import { captionBoxes, fitArtwork } from './labelSpace.js';
import { inspectVisual } from './visualCheck.js';
import { reconnectArtwork } from './artworkReconnect.js';
import { connectorSegments } from './connectorSegments.js';
import { edgeTargets } from './edgeTargets.js';
import { crosses } from './edgeRouting.js';
import { containsBox, overlaps } from './alignNodes.js';
import { shapeGeometry } from './editGeometry.js';

// Copy presentation attributes only. A card may reference an existing local
// gradient, marker or shadow, but no event handlers, external resources or IDs.
function copyPaint(from: Element, to: Element, keys: string[]) {
  for (const key of keys) {
    for (let el: Element | null = from; el?.nodeType === 1; el = el.parentNode as Element | null) {
      if (el.hasAttribute('style') || el.hasAttribute('class') || el.hasAttribute('transform'))
        throw new RangeError('无法可靠复制带样式或变换的节点。');
      const value = el.getAttribute(key);
      if (value !== null) {
        if (/url\s*\(/i.test(value) && !/^url\(#[\w.-]+\)$/.test(value))
          throw new RangeError('只支持内部样式引用。');
        to.setAttribute(key, value);
        break;
      }
      if (['filter', 'rx', 'ry', 'opacity'].includes(key)) break;
    }
  }
}

export function insertArtwork(
  source: string,
  edgeId: string,
  id: string,
  title: string,
  styleFrom?: string,
) {
  const review = inspectVisual(source);
  const { root, edges, canvas, boxes } = review;
  const edge = edges.find((e) => e.id === edgeId);
  const cards = artworkTargets(root);
  const template = cards.find((n) => n.id === (styleFrom || edge?.from));
  const from = boxes.find((n) => n.id === edge?.from),
    to = boxes.find((n) => n.id === edge?.to);
  const old = template && artworkBoxes([template])[0];
  const doc = root.ownerDocument!;
  const end = source.lastIndexOf('</' + root.tagName + '>');
  if (
    !/^step-\d+$/.test(id) ||
    doc.getElementById(id) ||
    doc.getElementById(id + '-in') ||
    end < 0 ||
    !title.trim() ||
    /[\r\n\u0000-\u001f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(title)
  )
    throw new RangeError('请选择有效的标题和节点 ID。');
  if (
    review.native ||
    !edge?.reconnectable ||
    !template ||
    !from ||
    !to ||
    !old ||
    !template.explicit ||
    template.rows.length !== 1 ||
    elements(template.body.parentNode as Element).length !== 2 ||
    elements(root).some((e) => e.tagName === 'style' || e.hasAttribute('transform')) ||
    review.uncertainEdges
  )
    throw new RangeError('请选择无变换、带明确端点与单行标题的简单卡片。');
  const row = template.rows[0]!.element;
  if (
    row.tagName !== 'text' ||
    !['x', 'y'].every((k) => row.hasAttribute(k) && Number.isFinite(Number(row.getAttribute(k))))
  )
    throw new RangeError('文字位置不明确。');
  const { width, height } = old;
  const cx = (from.x + from.width / 2 + to.x + to.width / 2) / 2 - width / 2;
  const cy = (from.y + from.height / 2 + to.y + to.height / 2) / 2 - height / 2;
  const paths = connectorSegments(edges.filter((e) => e !== edge));
  const reserved = [...boxes, ...captionBoxes(root)];
  const make = (tag: string) => doc.createElementNS(root.namespaceURI, tag);
  const group = make('g'),
    body = make(template.body.tagName),
    label = make('text'),
    wire = make('path');
  group.setAttribute('id', id);
  copyPaint(template.body, body, [
    'fill',
    'fill-opacity',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'filter',
    'rx',
    'ry',
    'opacity',
  ]);
  copyPaint(row, label, [
    'fill',
    'font-family',
    'font-size',
    'font-weight',
    'text-anchor',
    'letter-spacing',
    'dominant-baseline',
  ]);
  label.textContent = title;
  group.appendChild(body);
  group.appendChild(label);
  wire.setAttribute('id', id + '-in');
  wire.setAttribute('d', 'M0 0L1 1');
  wire.setAttribute('fill', 'none');
  copyPaint(edge.element, wire, [
    'stroke',
    'stroke-width',
    'stroke-linecap',
    'stroke-linejoin',
    'stroke-dasharray',
    'stroke-opacity',
    'marker-end',
  ]);
  const positions = [
    [cx, cy],
    [cx, cy - height - 18],
    [cx, cy + height + 18],
    [cx - width - 18, cy],
    [cx + width + 18, cy],
  ] as const;
  for (const [x, y] of positions) {
    const bounds = { x, y, width, height };
    const padded = { x: x - 6, y: y - 6, width: width + 12, height: height + 12 };
    if (
      !containsBox(canvas, bounds) ||
      reserved.some((n) => overlaps(n, padded)) ||
      paths.some((p) => crosses(p.start, p.end, padded))
    )
      continue;
    for (const [name, value] of Object.entries(shapeGeometry(template.body.tagName, bounds)))
      body.setAttribute(name, value);
    label.setAttribute('x', String(x + Number(row.getAttribute('x')) - old.x));
    label.setAttribute('y', String(y + Number(row.getAttribute('y')) - old.y));
    let after =
      source.slice(0, end) + serialize(wire) + '\n' + serialize(group) + '\n' + source.slice(end);
    after = fitArtwork(after, id);
    try {
      for (const [address, a, b] of [
        [edge.id, id, to.id],
        ['id:' + id + '-in', from.id, id],
      ] as const) {
        const updated = parseSvg(after),
          targets = artworkTargets(updated),
          routes = edgeTargets(updated, targets);
        const target = routes.find((e) => e.id === address);
        if (!target) throw new RangeError('无法核对新连线。');
        after = reconnectArtwork(after, updated, target, targets, routes, a, b).source;
      }
      const result = inspectVisual(after);
      const linked = (address: string, a?: string, b?: string) =>
        result.edges.some((e) => e.id === address && e.from === a && e.to === b);
      if (
        result.boxes.length === boxes.length + 1 &&
        result.edges.length === edges.length + 1 &&
        linked('id:' + id + '-in', from.id, id) &&
        linked(edge.id, id, to.id) &&
        edges.every((e) => e === edge || linked(e.id, e.from, e.to)) &&
        !result.report.issues.some(
          (i) =>
            ['obstruction', 'crossing', 'overlap'].includes(i.kind) &&
            !review.report.issues.some((prev) => prev.key === i.key),
        )
      )
        return { after, details: { styleFrom: template.id } };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  throw new RangeError('无法在不遮挡其他元素的情况下插入，请选择留白更大的连线。');
}
