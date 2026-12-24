import type { Element } from '@xmldom/xmldom';
import { artworkTargets } from './artworkTargets.js';
import { patchAttributes } from './artworkReconnect.js';
import { bodyOf, elements, parseSvg } from './chartDocument.js';

export type Finish = 'polish' | 'jade' | 'night';
type Card = { fill: string; stroke: string; ink: string; secondary: string; accent?: string };
type Palette = {
  canvas: string;
  panel: string;
  rule: string;
  heading: string;
  caption: string;
  connector: string;
  teal: string;
  gold: string;
  card: Card;
  strong: Card;
  green: Card;
  warm: Card;
};
const palettes: Record<'jade' | 'night', Palette> = {
  jade: {
    canvas: '#F6F7F1',
    panel: '#EBF0E9',
    rule: '#CEDAD2',
    heading: '#113D3B',
    caption: '#4D6865',
    connector: '#506E6B',
    teal: '#087467',
    gold: '#A45426',
    card: { fill: '#FFFFFF', stroke: '#91ADA5', ink: '#163D3B', secondary: '#45655F' },
    strong: { fill: '#103E3B', stroke: '#103E3B', ink: '#FFFFFF', secondary: '#C3E1D8' },
    green: {
      fill: '#086B5C',
      stroke: '#086B5C',
      ink: '#FFFFFF',
      secondary: '#D2F4EA',
      accent: '#8EE6C6',
    },
    warm: {
      fill: '#FDE4C9',
      stroke: '#D9A371',
      ink: '#6D3418',
      secondary: '#834B29',
      accent: '#B75B27',
    },
  },
  night: {
    canvas: '#101B30',
    panel: '#172640',
    rule: '#304563',
    heading: '#F2F6FF',
    caption: '#B7C9E0',
    connector: '#A3BBD6',
    teal: '#70E2C7',
    gold: '#FFD395',
    card: { fill: '#213453', stroke: '#496583', ink: '#F2F7FF', secondary: '#BDCEE8' },
    strong: { fill: '#C6C2FC', stroke: '#C6C2FC', ink: '#202045', secondary: '#40366A' },
    green: {
      fill: '#73E2C4',
      stroke: '#73E2C4',
      ink: '#0A3732',
      secondary: '#164E47',
      accent: '#137665',
    },
    warm: {
      fill: '#F8C68A',
      stroke: '#F8C68A',
      ink: '#422706',
      secondary: '#664118',
      accent: '#A76625',
    },
  },
};
export function hex(value: string | null) {
  if (!value) return;
  if (/^#[a-f0-9]{6}$/i.test(value)) return value.toUpperCase();
  if (/^#[a-f0-9]{3}$/i.test(value))
    return (
      '#' +
      [...value.slice(1)]
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
}
const fill = (e: Element) => hex(e.getAttribute('fill'));
const channels = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
function brightness(color: string) {
  const [r, g, b] = channels(color)
    .map((v) => v / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function contrast(a: string, b: string) {
  const x = brightness(a),
    y = brightness(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// Blend toward the higher-contrast extreme just enough to reach the target,
// retaining the existing hue rather than applying a fixed ink to every label.
export function readable(ink: string, bg: string, min: number) {
  if (contrast(ink, bg) >= min) return ink;
  const end = contrast('#FFFFFF', bg) > contrast('#000000', bg) ? 255 : 0;
  const rgb = channels(ink);
  for (let i = 1; i <= 100; i++) {
    const color =
      '#' +
      rgb
        .map((v) =>
          Math.round(v + ((end - v) * i) / 100)
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
        .toUpperCase();
    if (contrast(color, bg) >= min) return color;
  }
  return ink;
}
export function textInk(el: Element) {
  for (let e: Element | null = el; e?.nodeType === 1; e = e.parentNode as Element | null) {
    if (e.hasAttribute('fill')) return fill(e);
  }
  return '#000000';
}
export function protectedPaint(el: Element) {
  for (let e: Element | null = el; e?.nodeType === 1; e = e.parentNode as Element | null) {
    if (['style', 'mask', 'filter', 'clip-path', 'class'].some((k) => e!.hasAttribute(k)))
      return true;
    if (
      ['opacity', 'fill-opacity', 'stroke-opacity'].some(
        (k) => e!.hasAttribute(k) && Number(e!.getAttribute(k)) !== 1,
      )
    )
      return true;
  }
  return false;
}

type Target = {
  id: string;
  body: Element;
  labels: Element[];
  accent?: Element;
  native: boolean;
  simple: boolean;
};
function cards(root: Element, all: Element[]): Target[] {
  const nodes = all.filter(
    (el) => el.localName === 'g' && el.getAttribute('data-dsh-role') === 'node',
  );
  if (nodes.length)
    return nodes.flatMap((group) => {
      const id = group.getAttribute('id'),
        body = bodyOf(group);
      if (!id || !body) return [];
      const children = elements(group);
      const labels = children.filter(
        (e) =>
          e.localName === 'text' &&
          (e.getAttribute('id') === id + '-label' ||
            e.getAttribute('data-dsh-part') === 'label-continuation'),
      );
      const accent = children.find((e) => e.getAttribute('data-dsh-part') === 'accent');
      return [
        {
          id,
          body,
          labels,
          accent,
          native: true,
          simple: children.every((e) => e === body || e === accent || labels.includes(e)),
        },
      ];
    });
  return artworkTargets(root).map(({ id, body, rows }) => {
    const group = body.parentNode as Element;
    const labels = rows
      .map((r) => r.element)
      .filter((t) => t.parentNode === group && t.localName === 'text');
    const simple = elements(group).every(
      (e) => e === body || labels.includes(e) || ['title', 'desc'].includes(e.localName ?? ''),
    );
    return { id, body, labels, native: false, simple };
  });
}
function colors(theme: Palette, node: Target, bg: string) {
  // Keep semantic emphasis across repeated switches of the same diagram.
  if (['#EEEAFE', '#FFF0D8', palettes.jade.warm.fill, palettes.night.warm.fill].includes(bg))
    return theme.warm;
  if (
    node.accent ||
    ['#DBF3EF', '#DFEFED', palettes.jade.green.fill, palettes.night.green.fill].includes(bg)
  )
    return theme.green;
  if (
    bg === palettes.night.strong.fill ||
    (brightness(bg) < 0.22 && bg !== palettes.night.card.fill)
  )
    return theme.strong;
  return theme.card;
}

export function stylePreview(source: string, mode: Finish, onlyId?: string) {
  const root = parseSvg(source),
    all = elements(root);
  const targets = cards(root, all).filter((n) => onlyId === undefined || n.id === onlyId);
  const patches = new Map<Element, Record<string, string>>();
  const update = (el: Element, attrs: Record<string, string>) => {
    const entries = Object.entries(attrs).filter(
      ([k, v]) => el.getAttribute(k)?.toUpperCase() !== v,
    );
    if (entries.length) patches.set(el, { ...patches.get(el), ...Object.fromEntries(entries) });
  };
  const sheet = all.some((e) => e.localName === 'style') || /<\?xml-stylesheet/i.test(source);
  const theme = mode === 'polish' ? undefined : palettes[mode];
  let changed = 0,
    skipped = 0,
    corrected = 0;
  for (const node of targets) {
    const { body, labels, accent, simple } = node;
    const bg = fill(body);
    if (
      sheet ||
      !bg ||
      protectedPaint(body) ||
      !labels.length ||
      labels.some((e) => protectedPaint(e) || !textInk(e)) ||
      (theme && !simple) ||
      (accent && (!fill(accent) || protectedPaint(accent))) ||
      (body.hasAttribute('stroke') && !hex(body.getAttribute('stroke')))
    ) {
      skipped++;
      continue;
    }
    const count = patches.size;
    const paint = theme && colors(theme, node, bg);
    if (paint) {
      update(body, { fill: paint.fill, stroke: paint.stroke });
      if (accent) update(accent, { fill: paint.accent ?? paint.stroke });
    } else if (simple) {
      const stroke = hex(body.getAttribute('stroke'));
      if (stroke && stroke !== bg) update(body, { stroke: readable(stroke, bg, 2.2) });
    }
    let secondary = false;
    for (const [index, row] of labels.entries()) {
      if (index && row.getAttribute('data-dsh-break') !== 'soft') secondary = true;
      const ink = textInk(row)!;
      const desired = paint ? (secondary ? paint.secondary : paint.ink) : ink;
      const adjusted = readable(desired, paint?.fill ?? bg, 4.5);
      if (desired !== adjusted) corrected++;
      if (adjusted !== ink) update(row, { fill: adjusted });
      if (
        node.native &&
        !secondary &&
        (accent || labels.length > 1) &&
        row.getAttribute('font-weight') === '600'
      )
        update(row, { 'font-weight': '700' });
    }
    if (patches.size > count) changed++;
  }
  // Only recolor a complete, known slide. A partial night background could hide
  // inherited text, an external icon or an unrecognized caption.
  const slide =
    !!theme &&
    !onlyId &&
    targets.length > 0 &&
    !skipped &&
    targets.every((n) => n.native && n.simple) &&
    all.some((el) => el.getAttribute('data-dsh-theme') === 'presentation') &&
    all.every(
      (el) =>
        ['rect', 'ellipse', 'text', 'line', 'path', 'g'].includes(el.tagName) &&
        !protectedPaint(el),
    ) &&
    all
      .filter((el) => el.parentNode === root)
      .every(
        (e) =>
          ['node', 'edge', 'background'].includes(e.getAttribute('data-dsh-role') ?? '') ||
          /^dsh-(title|panel-)/.test(e.getAttribute('id') ?? ''),
      );
  if (theme && slide) {
    for (const el of all) {
      if (el.parentNode !== root) continue;
      const role = el.getAttribute('data-dsh-role');
      if (role === 'node') continue;
      if (role === 'edge') {
        const ports = el.getAttribute('data-dsh-inputs');
        const ink = ports ? (ports.includes('"Q"') ? theme.gold : theme.teal) : theme.connector;
        for (const part of elements(el)) {
          if (part.localName === 'text') update(part, { fill: ink });
          if (hex(part.getAttribute('stroke'))) update(part, { stroke: ink });
        }
      } else if (el.localName === 'text') {
        update(el, {
          fill: el.getAttribute('font-weight') === '400' ? theme.caption : theme.heading,
        });
      } else if (el.localName === 'rect' && fill(el)) {
        update(el, { fill: el.hasAttribute('data-dsh-theme') ? theme.canvas : theme.panel });
        if (hex(el.getAttribute('stroke'))) update(el, { stroke: theme.rule });
      }
    }
  }
  return { source: patchAttributes(source, patches), changed, skipped, corrected, slide };
}
