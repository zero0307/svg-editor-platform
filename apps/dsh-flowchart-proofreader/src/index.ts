import { proofread } from './proofread.js';

interface Host {
  fs: {
    resolve(path: string, options: { signal?: AbortSignal }): Promise<{ displayPath: string }>;
    readText(target: { displayPath: string }, signal?: AbortSignal): Promise<string>;
  };
  tools: { register(tool: ReturnType<typeof createTool>): () => void };
  effect(start: () => () => void): void;
}

export const name = 'svgframe-flowchart-proofreader';
export const inject = ['tools', 'fs'];

function createTool(fs: Host['fs']) {
  return {
    name: 'svg_proofread_flowchart',
    description:
      'Read a course SVG flowchart and report missing labels, overlapping rectangles and disconnected line endpoints with IDs.',
    parameters: {
      path: { type: 'string', required: true, description: 'Workspace SVG file path' },
    },
    output: {
      schema: {
        type: 'object',
        required: ['nodeCount', 'findings', 'warnings'],
        properties: {
          nodeCount: { type: 'integer' },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              required: ['rule', 'ids', 'message'],
              properties: {
                rule: { type: 'string' },
                ids: { type: 'array', items: { type: 'string' } },
                message: { type: 'string' },
              },
            },
          },
          warnings: { type: 'array', items: { type: 'string' } },
        },
      },
      render: (_args: unknown, report: ReturnType<typeof proofread>) => [
        { type: 'text', text: JSON.stringify(report) },
      ],
    },
    async execute(args: { path: string }, exec?: { signal?: AbortSignal }) {
      if (typeof args.path !== 'string' || !args.path.trim())
        throw new Error('path must be a non-empty string');
      const signal = exec?.signal;
      signal?.throwIfAborted();
      const target = await fs.resolve(args.path, { signal });
      const source = await fs.readText(target, signal);
      signal?.throwIfAborted();
      return proofread(source);
    },
  };
}
export function apply(host: Host) {
  host.effect(() => host.tools.register(createTool(host.fs)));
}
