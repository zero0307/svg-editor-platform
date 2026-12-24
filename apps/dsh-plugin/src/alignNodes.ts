import type { Bounds } from './edgeRouting.js';

type Axis = 'x' | 'y';
export type Guide = { x1: number; y1: number; x2: number; y2: number; spacing?: number };
const length = (b: Bounds, a: Axis) => (a === 'x' ? b.width : b.height);
const end = (b: Bounds, a: Axis) => b[a] + length(b, a);
const center = (b: Bounds, a: Axis) => b[a] + length(b, a) / 2;
export function overlaps(a: Bounds, b: Bounds) {
  return a.x < end(b, 'x') && a.y < end(b, 'y') && b.x < end(a, 'x') && b.y < end(a, 'y');
}
export function containsBox(canvas: Bounds, box: Bounds) {
  return (
    box.x >= canvas.x &&
    box.y >= canvas.y &&
    end(box, 'x') <= end(canvas, 'x') &&
    end(box, 'y') <= end(canvas, 'y')
  );
}

// Candidate deltas are measured against the unsnapped position at every frame.
// This avoids accumulated drift and lets Alt immediately restore free movement.
export function snapBounds(
  raw: Bounds,
  others: Bounds[],
  canvas: Bounds,
  tolerance: number,
  resize = false,
  axes: Axis[] = ['x', 'y'],
) {
  const box = { ...raw };
  const guides: Guide[] = [];
  if (tolerance <= 0 || !Number.isFinite(tolerance)) return { box, guides };
  for (const a of axes) {
    const b = a === 'x' ? 'y' : 'x';
    const matches: { delta: number; lines: Guide[] }[] = [];
    const span = (v: number, start: number, stop: number): Guide =>
      a === 'x' ? { x1: v, x2: v, y1: start, y2: stop } : { y1: v, y2: v, x1: start, x2: stop };
    for (const other of others) {
      for (const ratio of resize ? [1] : [0.5, 0, 1]) {
        const dest = other[a] + length(other, a) * ratio;
        const delta = dest - (raw[a] + length(raw, a) * ratio);
        if (Math.abs(delta) <= tolerance)
          matches.push({
            delta,
            lines: [span(dest, Math.min(raw[b], other[b]), Math.max(end(raw, b), end(other, b)))],
          });
      }
    }
    if (!resize) {
      const peers = others
        .filter((o) => Math.abs(center(o, b) - center(raw, b)) <= tolerance)
        .sort((u, v) => u[a] - v[a]);
      const left = peers.filter((o) => end(o, a) <= raw[a]);
      const right = peers.filter((o) => o[a] >= end(raw, a));
      const mid = center(raw, b);
      const gap = (start: number, stop: number): Guide => ({
        ...(a === 'x'
          ? { x1: start, x2: stop, y1: mid, y2: mid }
          : { y1: start, y2: stop, x1: mid, x2: mid }),
        spacing: stop - start,
      });
      function offer(target: number, first: Guide, second: Guide) {
        if (first.spacing! > 0 && Math.abs(target - raw[a]) <= tolerance)
          matches.unshift({ delta: target - raw[a], lines: [first, second] });
      }
      const l = left.at(-1),
        r = right[0],
        size = length(raw, a);
      if (l && r) {
        const pos = (end(l, a) + r[a] - size) / 2;
        offer(pos, gap(end(l, a), pos), gap(pos + size, r[a]));
      }
      if (l && left.length > 1) {
        const start = end(left.at(-2)!, a),
          pos = end(l, a) + l[a] - start;
        offer(pos, gap(start, l[a]), gap(end(l, a), pos));
      }
      if (r && right.length > 1) {
        const stop = right[1]![a],
          pos = r[a] - (stop - end(r, a)) - size;
        offer(pos, gap(end(r, a), stop), gap(pos + size, r[a]));
      }
    }
    for (const { delta, lines } of matches.sort((p, q) => Math.abs(p.delta) - Math.abs(q.delta))) {
      const key = resize ? (a === 'x' ? 'width' : 'height') : a;
      const next = { ...box, [key]: box[key] + delta };
      if (
        !containsBox(canvas, next) ||
        others.some((o) => overlaps(next, o)) ||
        next.width < 16 ||
        next.height < 16
      )
        continue;
      Object.assign(box, next);
      guides.push(...lines);
      break;
    }
  }
  return { box, guides };
}
