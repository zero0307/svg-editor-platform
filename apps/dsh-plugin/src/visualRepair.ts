import { inspectVisual, type VisualReview, type Finding } from './visualCheck.js';
import { editNode } from './directEdit.js';
import { nativeGraph } from './chartDocument.js';
import { patchAttributes, reconnectArtwork } from './artworkReconnect.js';
import { artworkTargets } from './artworkTargets.js';
import { prepareNativeEdit } from './nativeEditCandidate.js';
import type { Bounds } from './edgeRouting.js';
import type { Element } from '@xmldom/xmldom';

function moves(review: VisualReview, issue: Finding) {
  const { boxes, canvas } = review;
  const candidates: { id: string; box: Bounds; distance: number }[] = [];
  for (const id of [...issue.nodes].reverse()) {
    const n = boxes.find((b) => b.id === id)!;
    const other = boxes.find((b) => b.id !== id && issue.nodes.includes(b.id));
    const { width, height } = n;
    const add = (x: number, y: number) =>
      candidates.push({ id, box: { x, y, width, height }, distance: Math.hypot(x - n.x, y - n.y) });
    if (other) {
      add(other.x + other.width + 12, n.y);
      add(other.x - width - 12, n.y);
      add(n.x, other.y + other.height + 12);
      add(n.x, other.y - height - 12);
    } else {
      add(
        Math.min(canvas.x + canvas.width - width, Math.max(canvas.x, n.x)),
        Math.min(canvas.y + canvas.height - height, Math.max(canvas.y, n.y)),
      );
    }
  }
  return candidates.sort((a, b) => a.distance - b.distance);
}
type Candidate = () => Promise<string>;
function alternatives(source: string, review: VisualReview, issue: Finding) {
  const fix = review.fixes.get(issue.key);
  const options: Candidate[] = [];
  if (fix === 'move') {
    for (const { id, box } of moves(review, issue))
      options.push(() => editNode(source, id, { bounds: box }));
  } else if (fix === 'route') {
    for (const id of issue.edges) {
      const edge = review.edges.find((e) => e.id === id)!;
      if (!edge.from || !edge.to) continue;
      if (edge.artwork) {
        if (!edge.reconnectable) continue;
        const nodes = artworkTargets(review.root);
        // First allow the connection point to slide on the same card. A
        // fixed port can make a clean route between neighboring lines impossible.
        for (const style of [undefined, 'arc', 'angular', 'rounded'] as const)
          options.push(
            async () =>
              reconnectArtwork(
                source,
                review.root,
                edge,
                nodes,
                review.edges,
                edge.from,
                edge.to,
                style,
              ).source,
          );
      } else if (!edge.element.hasAttribute('data-dsh-inputs')) {
        for (const style of ['angular', 'arc', 'rounded'] as const)
          options.push(
            async () =>
              (
                await prepareNativeEdit(source, {
                  operation: 'reconnect',
                  path: 'before.svg',
                  output: 'after.svg',
                  edgeId: id,
                  connectorStyle: style,
                })
              ).after,
          );
      }
    }
  } else if (fix && 'position' in fix) {
    options.push(() => editNode(source, issue.nodes[0]!, { bounds: fix.position }));
  }
  return options;
}

function bindings(review: VisualReview) {
  return JSON.stringify([
    review.boxes.map((n) => [n.id, n.label]),
    review.edges
      .map((e) => [e.id, e.from, e.to, e.element.getAttribute('data-dsh-inputs')])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    review.canvas,
  ]);
}

// One pass accepts only strict improvements. No new finding may replace
// an existing one, and all identifiable nodes and connections must survive.
export async function repairVisual(original: string, onlyKey?: string) {
  let source = original;
  let review = inspectVisual(original);
  const initial = review.report;
  const selected = initial.issues.filter(
    (i) => i.fixable && (onlyKey === undefined || i.key === onlyKey),
  );
  const signature = bindings(review);
  async function accept(after: string, key?: string) {
    if (after === source) return false;
    const next = inspectVisual(after);
    const prior = new Set(review.report.issues.map((i) => i.key));
    if (
      next.report.issues.length >= prior.size ||
      next.report.issues.some((i) => !prior.has(i.key) || i.key === key) ||
      next.report.notes.some((note) => !review.report.notes.includes(note)) ||
      bindings(next) !== signature
    )
      return false;
    if (next.native) {
      const { graph, warnings } = await nativeGraph(after);
      if (warnings.length || graph.inferredEdges.length || graph.unresolvedEdges.length)
        return false;
    }
    source = after;
    review = next;
    return true;
  }
  const patches = new Map<Element, Record<string, string>>();
  for (const i of selected) {
    const fix = review.fixes.get(i.key);
    if (fix && typeof fix === 'object' && 'row' in fix)
      patches.set(fix.row, { ...patches.get(fix.row), ...fix.attributes });
  }
  if (patches.size) await accept(patchAttributes(source, patches), onlyKey);
  let attempts = 0;
  for (const entry of selected) {
    const issue = review.report.issues.find((i) => i.key === entry.key);
    if (!issue) continue;
    for (const candidate of alternatives(source, review, issue)) {
      if (++attempts > 36) break;
      try {
        if (await accept(await candidate(), issue.key)) break;
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
      }
    }
    if (attempts > 36) break;
  }
  const remaining = new Set(review.report.issues.map((i) => i.key));
  return {
    source,
    report: review.report,
    resolved: initial.issues.filter((i) => !remaining.has(i.key)),
    limited: attempts > 36,
  };
}
