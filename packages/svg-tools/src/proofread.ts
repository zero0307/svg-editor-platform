import { registerDefaultShapes } from '@svgframe/builtins';
import { ShapeProviderRegistry } from '@svgframe/core';
import { parseSvgSyntax, XmlSvgCodec } from '@svgframe/svg-xml';
import type { SvgSyntaxElement } from '@svgframe/svg-xml';

export interface Finding {
  rule: string;
  ids: string[];
  message: string;
}

interface ProofNode {
  readonly id: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly label: string | undefined;
}

interface ProofLine {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * Read an SVG flowchart and report missing labels, overlapping rectangles and
 * detached line endpoints.
 *
 * The strict codec is preferred. If it rejects otherwise readable SVG because
 * of a percentage root width, non-flowchart markup such as `<style>` or
 * `<path>`, the tolerant syntax tree is inspected with the same three rules.
 */
export function proofread(source: string) {
  const providers = new ShapeProviderRegistry();
  registerDefaultShapes(providers);
  try {
    const { document, warnings } = new XmlSvgCodec(providers).decode(source);
    document.validate();
    const elements = document.all();
    const nodes = elements
      .filter((shape) => shape.tag === 'rect')
      .map((shape): ProofNode => {
        const geometry = shape.geometry();
        const left = Number(geometry.x);
        const top = Number(geometry.y);
        const label = document.find(shape.id + '-label');
        return {
          id: shape.id,
          left,
          top,
          right: left + Number(geometry.width),
          bottom: top + Number(geometry.height),
          label: label?.tag === 'text' ? (label.textContent() ?? '') : undefined,
        };
      });
    const lines = elements
      .filter((shape) => shape.tag === 'line')
      .map((shape): ProofLine => {
        const coordinates = shape.geometry();
        return {
          id: shape.id,
          x1: Number(coordinates.x1),
          y1: Number(coordinates.y1),
          x2: Number(coordinates.x2),
          y2: Number(coordinates.y2),
        };
      });
    return analyze(nodes, lines, warnings);
  } catch (strictError) {
    const parsed = parseSvgSyntax(source);
    if (!parsed.ok) throw strictError;
    return proofreadSyntax(parsed.root);
  }
}

function analyze(
  nodes: readonly ProofNode[],
  lines: readonly ProofLine[],
  warnings: readonly string[],
) {
  const findings: Finding[] = [];
  for (const node of nodes) {
    if (node.label === undefined || !node.label.trim()) {
      findings.push({ rule: 'missing-label', ids: [node.id], message: '节点缺少非空的配套文字。' });
    }
  }
  for (const [index, a] of nodes.entries()) {
    for (const b of nodes.slice(index + 1)) {
      if (
        Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
        Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom)
      ) {
        findings.push({ rule: 'overlap', ids: [a.id, b.id], message: '两个节点的内部区域重叠。' });
      }
    }
  }
  for (const line of lines) {
    const endpoints = [
      ['1', line.x1, line.y1],
      ['2', line.x2, line.y2],
    ] as const;
    for (const [end, x, y] of endpoints) {
      if (
        !nodes.some(
          (node) => node.left <= x && x <= node.right && node.top <= y && y <= node.bottom,
        )
      ) {
        findings.push({
          rule: 'detached-endpoint',
          ids: [line.id],
          message: '连线端点 ' + end + ' (' + x + ', ' + y + ') 未落在任何节点内或边界上。',
        });
      }
    }
  }
  return { nodeCount: nodes.length, findings, warnings };
}

function proofreadSyntax(root: SvgSyntaxElement) {
  const records: { element: SvgSyntaxElement; id: string }[] = [];
  const used = new Set<string>();
  const counters = new Map<string, number>();
  const visit = (element: SvgSyntaxElement): void => {
    const explicit = element.id ?? element.attributes['id'];
    let id = explicit;
    if (id === undefined || id.length === 0) {
      let number = counters.get(element.tag) ?? 1;
      while (used.has(element.tag + number)) number += 1;
      id = element.tag + number;
      counters.set(element.tag, number + 1);
    }
    used.add(id);
    records.push({ element, id });
    for (const child of element.children) visit(child);
  };
  for (const child of root.children) visit(child);

  const numberAttribute = (element: SvgSyntaxElement, name: string): number => {
    const value = Number(element.attributes[name] ?? 0);
    return Number.isFinite(value) ? value : 0;
  };
  const nodes = records
    .filter(({ element }) => element.tag === 'rect')
    .map(({ element, id }): ProofNode => {
      const left = numberAttribute(element, 'x');
      const top = numberAttribute(element, 'y');
      const label = records.find(
        ({ element: labelElement, id: labelId }) =>
          labelElement.tag === 'text' && labelId === id + '-label',
      )?.element.text;
      return {
        id,
        left,
        top,
        right: left + numberAttribute(element, 'width'),
        bottom: top + numberAttribute(element, 'height'),
        label,
      };
    });
  const lines = records
    .filter(({ element }) => element.tag === 'line')
    .map(({ element, id }): ProofLine => ({
      id,
      x1: numberAttribute(element, 'x1'),
      y1: numberAttribute(element, 'y1'),
      x2: numberAttribute(element, 'x2'),
      y2: numberAttribute(element, 'y2'),
    }));
  return analyze(nodes, lines, []);
}

/** Structured proofreading result returned by the shared flowchart checker. */
export type ProofreadResult = ReturnType<typeof proofread>;
