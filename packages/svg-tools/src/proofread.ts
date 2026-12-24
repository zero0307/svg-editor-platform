import { registerDefaultShapes } from '@svgframe/builtins';
import { ShapeProviderRegistry } from '@svgframe/core';
import { XmlSvgCodec } from '@svgframe/svg-xml';

export interface Finding {
  rule: string;
  ids: string[];
  message: string;
}

export function proofread(source: string) {
  const providers = new ShapeProviderRegistry();
  registerDefaultShapes(providers);
  const { document, warnings } = new XmlSvgCodec(providers).decode(source);
  document.validate();
  const elements = document.all();
  const nodes = elements.filter((shape) => shape.tag === 'rect');
  const findings: Finding[] = [];
  for (const node of nodes) {
    const label = document.find(node.id + '-label');
    if (label?.tag !== 'text' || !label.textContent()?.trim())
      findings.push({ rule: 'missing-label', ids: [node.id], message: '节点缺少非空的配套文字。' });
  }
  const boxes = nodes.map((node) => {
    const geometry = node.geometry();
    const left = Number(geometry.x),
      top = Number(geometry.y);
    return {
      id: node.id,
      left,
      top,
      right: left + Number(geometry.width),
      bottom: top + Number(geometry.height),
    };
  });
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      if (
        Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
        Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom)
      )
        findings.push({ rule: 'overlap', ids: [a.id, b.id], message: '两个节点的内部区域重叠。' });
    }
  }
  for (const line of elements.filter((shape) => shape.tag === 'line')) {
    const coordinates = line.geometry();
    for (const end of ['1', '2']) {
      const x = Number(coordinates['x' + end]),
        y = Number(coordinates['y' + end]);
      if (!boxes.some((b) => b.left <= x && x <= b.right && b.top <= y && y <= b.bottom))
        findings.push({
          rule: 'detached-endpoint',
          ids: [line.id],
          message: '连线端点 ' + end + ' (' + x + ', ' + y + ') 未落在任何节点内或边界上。',
        });
    }
  }
  return { nodeCount: nodes.length, findings, warnings };
}

/** Structured proofreading result returned by the shared flowchart checker. */
export type ProofreadResult = ReturnType<typeof proofread>;
