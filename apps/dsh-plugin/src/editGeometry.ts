import type { Element } from '@xmldom/xmldom';
import type { ChartNode } from './flowchart.js';
import { crosses } from './edgeRouting.js';
import { clearOf } from './curveRoute.js';
import { quadraticPoints } from './session.cjs';
import { elements } from './chartDocument.js';
import type { Bounds } from './edgeRouting.js';

export function checkPlacement(box: Bounds, canvas: Bounds, others: Bounds[]) {
  const { x, y, width, height } = box;
  if (![x, y, width, height].every(Number.isFinite) || width < 16 || height < 16)
    throw new RangeError('节点宽高至少为 16。');
  if (
    x < canvas.x ||
    y < canvas.y ||
    x + width > canvas.x + canvas.width ||
    y + height > canvas.y + canvas.height
  )
    throw new RangeError('请将节点放在画布内。');
  if (
    others.some(
      (b) => x < b.x + b.width && b.x < x + width && y < b.y + b.height && b.y < y + height,
    )
  )
    throw new RangeError('节点会重叠，请换一个位置。');
}

export function shapeGeometry(shape: string, box: Bounds): Record<string, string> {
  const { x, y, width, height } = box;
  if (shape === 'rect')
    return { x: String(x), y: String(y), width: String(width), height: String(height) };
  const center = { cx: String(x + width / 2), cy: String(y + height / 2) };
  if (shape === 'circle') {
    if (width !== height) throw new RangeError('圆形节点需等比缩放。');
    return { ...center, r: String(width / 2) };
  }
  return { ...center, rx: String(width / 2), ry: String(height / 2) };
}

export function checkInsertSpace(node: ChartNode, unrelatedEdges: Element[]) {
  for (const group of unrelatedEdges) {
    const blocked = elements(group).some((shape) => {
      const n = (key: string) => Number(shape.getAttribute(key));
      if (shape.localName === 'line')
        return crosses({ x: n('x1'), y: n('y1') }, { x: n('x2'), y: n('y2') }, node, 2);
      if (shape.localName !== 'path') return false;
      const p = quadraticPoints(shape.getAttribute('d')!);
      return !clearOf({ x: p.x1, y: p.y1 }, { x: p.cx, y: p.cy }, { x: p.x2, y: p.y2 }, node, 2);
    });
    if (blocked)
      throw new RangeError(
        'Inserted node would cover preserved edge ' +
          group.getAttribute('id') +
          '. Choose free x/y coordinates.',
      );
  }
}
