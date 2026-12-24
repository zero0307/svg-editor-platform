import { DomainError, Numbers } from '@svgframe/core';
import type { ReadonlyDocument, ReadonlyShape } from '@svgframe/core';
import { parseSvgSyntax } from '@svgframe/svg-xml';
import type { SvgSyntaxElement } from '@svgframe/svg-xml';
import type { SvgFileGateway } from './SvgFileGateway.js';
import type { SvgRuntime } from './SvgRuntime.js';

/** Phase 1 provider order first; unknown kinds follow in stable alphabetical order. */
const KIND_ORDER = ['rect', 'circle', 'ellipse', 'line', 'text', 'g'] as const;

/** Structured result of one read-only SVG inspection. */
export interface SvgInspection {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly elements: number;
  readonly kinds: Readonly<Record<string, number>>;
  readonly rootChildren: readonly string[];
}

const parseLength = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  try {
    return Numbers.parse(value.trim().replace(/px$/i, ''), 'length');
  } catch {
    return undefined;
  }
};

const parseViewBox = (value: string | undefined): { width: number; height: number } | undefined => {
  if (value === undefined) return undefined;
  const parts = value.trim().split(/[\s,]+/);
  if (parts.length !== 4) return undefined;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((number) => !Number.isFinite(number))) return undefined;
  const width = numbers[2];
  const height = numbers[3];
  if (width === undefined || height === undefined) return undefined;
  return { width, height };
};

/**
 * Read-only inspection over the public runtime: decode through the strict codec
 * and the registered providers when possible, then project canvas size, element
 * count, kind histogram and root children. Generic SVG syntax (for example a
 * percentage root width or non-flowchart elements) falls back to the tolerant
 * syntax layer so inspection still works without claiming editable support.
 */
export class SvgInspector {
  constructor(private readonly runtime: SvgRuntime) {}

  async inspect(
    path: string,
    gateway: SvgFileGateway,
    signal?: AbortSignal,
  ): Promise<SvgInspection> {
    if (typeof path !== 'string' || path.trim().length === 0)
      throw new DomainError('path must be a non-empty string');
    signal?.throwIfAborted();

    const target = await gateway.resolve(path, { signal });
    const info = await gateway.stat(target, signal);
    if (info === undefined) throw new DomainError(`file not found: ${path}`);

    const source = await gateway.readText(target, signal);
    signal?.throwIfAborted();
    return this.inspectSource(path, source);
  }

  /**
   * Inspect source text directly (used by VSCode) or after a gateway read (DSH).
   * Strictly editable SVG keeps the original projection; otherwise the tolerant
   * syntax tree is projected read-only.
   */
  inspectSource(path: string, source: string): SvgInspection {
    if (typeof path !== 'string' || path.trim().length === 0)
      throw new DomainError('path must be a non-empty string');
    try {
      const decoded = this.runtime.codec.decode(source);
      decoded.document.validate();
      return SvgInspector.project(path, decoded.document);
    } catch (strictError) {
      const parsed = parseSvgSyntax(source);
      if (!parsed.ok) throw strictError;
      return SvgInspector.projectSyntax(path, parsed.root);
    }
  }

  /** Pure projection shared by tests and the tool body. */
  static project(path: string, document: ReadonlyDocument): SvgInspection {
    const elements = document.all();
    return Object.freeze({
      path,
      width: document.width,
      height: document.height,
      elements: elements.length,
      kinds: Object.freeze(SvgInspector.countKinds(elements)),
      rootChildren: Object.freeze(document.root.children().map((shape) => shape.id)),
    });
  }

  private static projectSyntax(path: string, root: SvgSyntaxElement): SvgInspection {
    const elements: SvgSyntaxElement[] = [];
    const visit = (node: SvgSyntaxElement): void => {
      elements.push(node);
      for (const child of node.children) visit(child);
    };
    for (const child of root.children) visit(child);

    const viewBox = parseViewBox(root.attributes['viewBox']);
    const width = parseLength(root.attributes['width']) ?? viewBox?.width ?? 800;
    const height = parseLength(root.attributes['height']) ?? viewBox?.height ?? 600;
    return Object.freeze({
      path,
      width,
      height,
      elements: elements.length,
      kinds: Object.freeze(SvgInspector.countKindNames(elements.map((element) => element.tag))),
      rootChildren: Object.freeze(
        root.children.map((child) => child.id ?? child.attributes['id'] ?? child.tag),
      ),
    });
  }

  private static countKinds(elements: readonly ReadonlyShape[]): Record<string, number> {
    return SvgInspector.countKindNames(elements.map((element) => element.kind));
  }

  private static countKindNames(kinds: readonly string[]): Record<string, number> {
    const counts = new Map<string, number>();
    for (const kind of kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const ordered = [...counts.entries()].sort(([left], [right]) => {
      const leftIndex = KIND_ORDER.indexOf(left as (typeof KIND_ORDER)[number]);
      const rightIndex = KIND_ORDER.indexOf(right as (typeof KIND_ORDER)[number]);
      if (leftIndex !== -1 || rightIndex !== -1)
        return (
          (leftIndex === -1 ? KIND_ORDER.length : leftIndex) -
          (rightIndex === -1 ? KIND_ORDER.length : rightIndex)
        );
      return left < right ? -1 : left > right ? 1 : 0;
    });
    return Object.fromEntries(ordered);
  }
}
