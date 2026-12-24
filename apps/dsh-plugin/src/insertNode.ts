import type { Element } from '@xmldom/xmldom';
import type { ChartNode } from './flowchart.js';
import { bodyOf, elements } from './chartDocument.js';
import { checkInsertSpace } from './editGeometry.js';
import { containsBox, overlaps } from './alignNodes.js';
import { captionBoxes, labelSpace } from './labelSpace.js';
import type { EditRequest } from './editFlowchart.js';

export function insertion(
  root: Element,
  req: EditRequest,
  from: ChartNode,
  to: ChartNode,
  nodes: ChartNode[],
  edges: Element[],
) {
  const template =
    req.styleFrom === undefined
      ? ([from, to].find((n) => n.shape !== 'ellipse' && n.width >= 72 && n.height >= 32) ?? from)
      : nodes.find((n) => n.id === req.styleFrom);
  if (!template) throw new RangeError('Choose a valid template node ID.');
  const width = req.width ?? template.width,
    height = req.height ?? template.height;
  if (![width, height].every((v) => Number.isFinite(v) && v > 0))
    throw new RangeError('Invalid inserted node size.');
  const x = req.x ?? (from.x + from.width / 2 + to.x + to.width / 2 - width) / 2;
  const y = req.y ?? (from.y + from.height / 2 + to.y + to.height / 2 - height) / 2;
  const canvas = {
    x: 0,
    y: 0,
    width: Number(root.getAttribute('width')),
    height: Number(root.getAttribute('height')),
  };
  const reserved = [...nodes, ...captionBoxes(root)];
  const positions = [{ x, y }];
  if (req.x === undefined && req.y === undefined) {
    const padding = 24;
    for (const n of [from, to, ...nodes.filter((n) => n !== from && n !== to)]) {
      for (const top of [n.y - height - padding, n.y + n.height + padding])
        positions.push({ x, y: top }, { x: n.x + (n.width - width) / 2, y: top });
      for (const left of [n.x - width - padding, n.x + n.width + padding])
        positions.push({ x: left, y }, { x: left, y: n.y + (n.height - height) / 2 });
    }
    const cost = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
    positions.sort((a, b) => cost(a) - cost(b));
  }
  for (const p of positions) {
    const node: ChartNode = {
      ...p,
      id: req.nodeId!,
      label: req.label!,
      width,
      height,
      shape: template.shape,
    };
    const gap = req.x === undefined && req.y === undefined ? 10 : 0;
    const room = { x: p.x - gap, y: p.y - gap, width: width + gap * 2, height: height + gap * 2 };
    if (!containsBox(canvas, node) || reserved.some((o) => overlaps(room, o))) continue;
    try {
      checkInsertSpace(node, edges);
    } catch (err) {
      if (err instanceof RangeError && positions.length > 1) continue;
      throw err;
    }
    return { node, template };
  }
  throw new RangeError('Choose free x/y coordinates for the inserted node.');
}

function copy(source: Element, target: Element, keys: string[]) {
  for (const key of keys)
    if (source.hasAttribute(key)) target.setAttribute(key, source.getAttribute(key)!);
}
export function inheritNodeStyle(group: Element, template: Element, node: ChartNode) {
  const body = bodyOf(group)!,
    original = bodyOf(template)!;
  copy(
    original,
    body,
    ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'rx', 'ry'].filter(
      (k) => body.tagName === 'rect' || !['rx', 'ry'].includes(k),
    ),
  );
  const parts = elements(template);
  const title = parts.find((e) => e.getAttribute('id') === template.getAttribute('id') + '-label')!;
  const subtitle = parts.find(
    (e) =>
      e.getAttribute('data-dsh-part') === 'label-continuation' &&
      e.getAttribute('data-dsh-break') !== 'soft',
  );
  let secondary = false;
  for (const row of elements(group).filter((e) => e.tagName === 'text')) {
    if (row.hasAttribute('data-dsh-break') && row.getAttribute('data-dsh-break') !== 'soft')
      secondary = true;
    const src = secondary && subtitle ? subtitle : title;
    copy(src, row, ['fill', 'font-family', 'font-weight']);
    const previous = row.getAttribute('font-size')!;
    if (src.hasAttribute('font-size')) {
      row.setAttribute('font-size', src.getAttribute('font-size')!);
      if (
        !labelSpace(row, node)?.fits ||
        Number(src.getAttribute('font-size')) > Number(previous) * 1.15
      )
        row.setAttribute('font-size', previous);
    }
    if (Number(row.getAttribute('font-size')) < 9)
      throw new RangeError('请缩短标题或增大插入节点。');
  }
  const accent = parts.find((e) => e.getAttribute('data-dsh-part') === 'accent');
  if (accent && node.height >= 32 && node.width >= 72) {
    const bar = accent.cloneNode(false) as Element;
    bar.setAttribute('id', node.id + '-accent');
    bar.setAttribute('x', String(node.x + 5));
    bar.setAttribute('y', String(node.y + 9));
    bar.setAttribute('height', String(node.height - 18));
    group.insertBefore(group.ownerDocument!.importNode(bar, true), body.nextSibling);
  }
}
