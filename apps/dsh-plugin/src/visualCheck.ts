import type { Element } from '@xmldom/xmldom';
import { artworkTargets } from './artworkTargets.js';
import { artworkBoxes, nearbyEnds } from './artworkEndpoints.js';
import { chartNode, elements, parseSvg } from './chartDocument.js';
import { edgeTargets } from './edgeTargets.js';
import { connectorSegments } from './connectorSegments.js';
import type { Segment } from './connectorCrossings.js';
import { crosses, type Bounds } from './edgeRouting.js';
import type { ChartNode } from './flowchart.js';
import { contrast, hex, protectedPaint, readable, textInk } from './stylePreview.js';
import { labelSpace } from './labelSpace.js';
import { containsBox, overlaps } from './alignNodes.js';

export type FindingKind =
  'overflow' | 'contrast' | 'overlap' | 'outside' | 'obstruction' | 'crossing' | 'alignment';
export type Finding = {
  key: string;
  kind: FindingKind;
  nodes: string[];
  edges: string[];
  detail: string;
  fixable: boolean;
};
export type Suggestion =
  { row: Element; attributes: Record<string, string> } | { position: Bounds } | 'move' | 'route';

// Test for a transverse intersection, not a common attachment or a shared bus.
function intersect(a: Segment, b: Segment) {
  const dx = a.end.x - a.start.x,
    dy = a.end.y - a.start.y;
  const ex = b.end.x - b.start.x,
    ey = b.end.y - b.start.y;
  const area = dx * ey - dy * ex;
  if (Math.abs(area) < 1e-7) return false;
  const x = b.start.x - a.start.x,
    y = b.start.y - a.start.y;
  const t = (x * ey - y * ex) / area,
    u = (x * dy - y * dx) / area;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

function viewBox(root: Element) {
  const dims = root
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number) ?? [0, 0, Number(root.getAttribute('width')), Number(root.getAttribute('height'))];
  const [x, y, width, height] = dims;
  if (
    dims.length !== 4 ||
    !dims.every(Number.isFinite) ||
    !width ||
    !height ||
    width < 0 ||
    height < 0
  )
    throw new RangeError('需要有效的 SVG 画布尺寸。');
  return { x: x!, y: y!, width, height };
}

function alignment(box: ChartNode, others: ChartNode[]) {
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height';
    const near = others.filter(
      (n) => n !== box && Math.abs(n[size] - box[size]) < 0.5 && Math.abs(n[axis] - box[axis]) <= 4,
    );
    const guide = near.find(
      (n) => n[axis] !== box[axis] && near.some((m) => m !== n && m[axis] === n[axis]),
    );
    if (guide && !near.some((n) => n[axis] === box[axis])) {
      const next = { ...box, [axis]: guide[axis] };
      if (!others.some((n) => n !== box && overlaps(n, next))) return next;
    }
  }
}

export function inspectVisual(source: string) {
  const root = parseSvg(source),
    all = elements(root),
    canvas = viewBox(root);
  const nativeGroups = all.filter(
    (e) => e.tagName === 'g' && e.getAttribute('data-dsh-role') === 'node',
  );
  const native = !!nativeGroups.length;
  const cards = native ? [] : artworkTargets(root);
  const groups = native ? nativeGroups : cards.map((n) => n.body.parentNode as Element);
  const boxes = native
    ? groups.map((g) => chartNode(g, g.getElementsByTagName('text')[0]?.textContent ?? ''))
    : artworkBoxes(cards);
  const edges = edgeTargets(root, cards);
  const issues: Finding[] = [];
  const fixes = new Map<string, Suggestion>();
  const notes = new Set<string>();
  function add(
    kind: FindingKind,
    nodes: string[],
    edges: string[],
    detail: string,
    fix?: Suggestion,
    line?: number,
  ) {
    const key = JSON.stringify([kind, nodes, edges, line]);
    issues.push({ key, kind, nodes, edges, detail, fixable: !!fix });
    if (fix) fixes.set(key, fix);
  }
  const sheet = all.some((e) => e.localName === 'style') || /<\?xml-stylesheet/i.test(source);
  const partial = boxes.length !== groups.length || all.some((e) => e.hasAttribute('transform'));
  // The picker's larger hit tolerance is useful for manual selections.
  // Automatic fixes require both endpoints to actually touch their cards.
  const missing = edges.some((e) => {
    if (!e.from || !e.to) return true;
    if (!e.artwork) return false;
    const tight = nearbyEnds(e, boxes, 4);
    return e.from !== tight.from || e.to !== tight.to;
  });
  if (!boxes.length) notes.add('没有可检查的节点框。');
  if (sheet || partial) notes.add('样式表或坐标变换影响的项目未完整检查。');
  if (missing) notes.add('有连线端点无法唯一确认，保留原走线。');
  const canMove = !sheet && !partial && !missing;
  for (const [i, box] of boxes.entries()) {
    const group = groups.find((g) => g.getAttribute('id') === box.id)!;
    const body = native
      ? (Array.from(group.childNodes).find((n) =>
          ['rect', 'ellipse'].includes(n.nodeName),
        ) as Element)
      : cards.find((n) => n.id === box.id)!.body;
    const labels = Array.from(group.getElementsByTagName('text')).filter(
      (e) => e.parentNode === group,
    );
    const name = box.label || box.id;
    if (!containsBox(canvas, box))
      add('outside', [box.id], [], name + ' 超出画布', canMove ? 'move' : undefined);
    for (const other of boxes.slice(i + 1))
      if (overlaps(box, other))
        add(
          'overlap',
          [box.id, other.id],
          [],
          name + ' 与 ' + other.label + ' 重叠',
          canMove ? 'move' : undefined,
        );
    const pos = alignment(box, boxes);
    if (pos)
      add(
        'alignment',
        [box.id],
        [],
        name + ' 与同排或同列偏差不超过 4 个单位',
        canMove ? { position: pos } : undefined,
      );
    if (sheet) continue;
    const bg = hex(body.getAttribute('fill'));
    for (const [line, row] of labels.entries()) {
      const space = labelSpace(row, box);
      if (space && !space.fits)
        add(
          'overflow',
          [box.id],
          [],
          name + ' 第 ' + (line + 1) + ' 行可能超出边框',
          space.next ? { row, attributes: { 'font-size': String(space.next) } } : undefined,
          line,
        );
      const ink = textInk(row);
      if (ink && bg && !protectedPaint(body) && !protectedPaint(row)) {
        const ratio = contrast(ink, bg);
        if (ratio < 4.5)
          add(
            'contrast',
            [box.id],
            [],
            name + ' 第 ' + (line + 1) + ' 行对比度 ' + ratio.toFixed(2) + '∶1',
            { row, attributes: { fill: readable(ink, bg, 4.5) } },
            line,
          );
      } else notes.add('已跳过复杂填色和不透明度的对比度计算。');
      if (!space) notes.add('部分文字无法估算尺寸。');
    }
  }
  const paths = edges.map((edge) => {
    let route = edge;
    if (!edge.artwork) {
      const parts = elements(edge.element).filter((el) =>
        ['line', 'path', 'polyline'].includes(el.tagName),
      );
      route = {
        ...edge,
        parts: edge.parts.filter((_, i) => parts[i]?.getAttribute('data-dsh-part') !== 'arrow'),
      };
    }
    return {
      edge,
      segments: connectorSegments([route]),
      fixable: canMove && !!(native || edge.reconnectable),
    };
  });
  let budget = 2000000;
  outer: for (const [i, { edge, segments, fixable }] of paths.entries()) {
    for (const box of boxes) {
      if (edge.from === box.id || edge.to === box.id) continue;
      if (segments.some((s) => crosses(s.start, s.end, box)))
        add(
          'obstruction',
          [box.id],
          [edge.id],
          edge.title + ' 穿过 ' + box.label,
          fixable ? 'route' : undefined,
        );
    }
    for (const other of paths.slice(i + 1)) {
      budget -= segments.length * other.segments.length;
      if (budget < 0) {
        notes.add('密集路径达到分析上限，部分交叉点未检查。');
        break outer;
      }
      if (segments.some((a) => other.segments.some((b) => intersect(a, b))))
        add(
          'crossing',
          [],
          [edge.id, other.edge.id],
          edge.title + ' 与 ' + other.edge.title + ' 交叉',
          fixable || other.fixable ? 'route' : undefined,
        );
    }
  }
  const report = { nodes: boxes.length, edges: edges.length, issues, notes: [...notes] };
  return { report, fixes, boxes, edges, canvas, root, native, uncertainEdges: missing };
}
export type VisualReview = ReturnType<typeof inspectVisual>;
