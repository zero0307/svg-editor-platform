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
  return { nodeCount: nodes.length, findings, warnings };
}
