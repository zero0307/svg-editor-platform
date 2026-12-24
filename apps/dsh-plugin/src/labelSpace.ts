import type { Element } from '@xmldom/xmldom';
import { fontSize, wrapLabel } from './chartText.js';
import type { Bounds } from './edgeRouting.js';
import { patchAttributes } from './artworkReconnect.js';
import { artworkTargets } from './artworkTargets.js';
import { artworkBoxes } from './artworkEndpoints.js';
import { parseSvg } from './chartDocument.js';

function inherited(el: Element, key: string, fallback: string) {
  for (let e: Element | null = el; e?.nodeType === 1; e = e.parentNode as Element | null)
    if (e.hasAttribute(key)) return e.getAttribute(key)!;
  return fallback;
}

// Estimate in SVG user units, respecting explicit baselines and text anchors.
// Do not infer geometry through stylesheets, text paths, dx lists or transforms.
export function labelSpace(row: Element, box: Bounds, value = row.textContent ?? '') {
  if (
    row.localName !== 'text' ||
    !row.hasAttribute('x') ||
    !row.hasAttribute('y') ||
    ['dx', 'dy', 'rotate', 'textLength', 'dominant-baseline', 'lengthAdjust'].some((k) =>
      row.hasAttribute(k),
    ) ||
    row.getElementsByTagName('*').length ||
    !value.trim()
  )
    return;
  for (let e: Element | null = row; e?.nodeType === 1; e = e.parentNode as Element | null) {
    if (
      ['style', 'transform', 'class', 'writing-mode', 'direction'].some((k) => e!.hasAttribute(k))
    )
      return;
  }
  const size = Number(inherited(row, 'font-size', '16').replace(/px$/, '')),
    x = Number(row.getAttribute('x')),
    y = Number(row.getAttribute('y'));
  const letter = Number(inherited(row, 'letter-spacing', '0').replace(/px$/, ''));
  const anchor = inherited(row, 'text-anchor', 'start');
  if (
    ![size, x, y, letter].every(Number.isFinite) ||
    size <= 0 ||
    !['middle', 'start', 'end'].includes(anchor)
  )
    return;
  const left = x - box.x,
    right = box.width - left;
  const room = anchor === 'middle' ? 2 * Math.min(left, right) : anchor === 'end' ? left : right;
  // In normal text ASCII operators have Latin advances. The chart layout
  // estimator treats symbols as full-width, which can shrink a fitting title.
  const advance = wrapLabel(value.replace(/[<>=+&]/g, 'A'), Infinity)[0]!.width / fontSize;
  const tracking = Math.max(0, [...value].length - 1) * letter;
  const vertical = Math.min((y - box.y) / 0.86, (box.y + box.height - y) / 0.24);
  const fits = advance * size + tracking <= room + 0.1 && size <= vertical + 0.1;
  const next = Math.floor(10 * Math.min(size, (room - 6 - tracking) / advance, vertical - 1)) / 10;
  return { fits, size, next: next >= Math.max(10, size * 0.7) ? next : undefined };
}

// A local edit may adjust the text size. The exact-byte artwork tool instead
// refuses excessive replacements so its "only the text changed" contract holds.
export function fitArtwork(source: string, id: string, index?: number, exact = false) {
  const root = parseSvg(source);
  if (root.getElementsByTagName('style').length || /<\?xml-stylesheet/i.test(source)) return source;
  const node = artworkTargets(root).find((n) => n.id === id);
  if (!node) return source;
  const box = artworkBoxes([node])[0];
  if (!box) return source;
  const patches = new Map<Element, Record<string, string>>();
  for (const [i, row] of node.rows.entries()) {
    if ((index !== undefined && i !== index) || row.element.parentNode !== node.body.parentNode)
      continue;
    const space = labelSpace(row.element, box);
    if (!space || space.fits) continue;
    if (exact || !space.next) throw new RangeError('文字可能超出节点，请缩短文字或先放大节点。');
    patches.set(row.element, { 'font-size': String(space.next) });
  }
  return patchAttributes(source, patches);
}

export function captionBoxes(root: Element): Bounds[] {
  return Array.from(root.getElementsByTagName('text'))
    .filter((e) => e.parentNode === root)
    .map((e) => {
      const size = Number(e.getAttribute('font-size')) || 16;
      const width = (wrapLabel(e.textContent ?? '', Infinity)[0]!.width * size) / fontSize;
      const anchor = e.getAttribute('text-anchor');
      const x =
        Number(e.getAttribute('x')) -
        width * (anchor === 'middle' ? 0.5 : anchor === 'end' ? 1 : 0);
      return {
        x: x - 4,
        y: Number(e.getAttribute('y')) - size - 4,
        width: width + 8,
        height: size * 1.35 + 8,
      };
    });
}
