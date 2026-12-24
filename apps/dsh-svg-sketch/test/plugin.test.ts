import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DshPluginContext, DshToolDefinition } from '../src/DshContracts.js';
import { apply, inject, name } from '../src/index.js';
import { FakeSvgFileGateway } from './FakeSvgFileGateway.js';

/** Minimal fake of the DSH tool registry the plugin registers into. */
class FakeToolRegistry {
  readonly registered = new Map<string, DshToolDefinition>();
  readonly events: string[] = [];

  register(tool: DshToolDefinition): () => void {
    this.registered.set(tool.name, tool);
    this.events.push(`register:${tool.name}`);
    return () => {
      this.registered.delete(tool.name);
      this.events.push(`unregister:${tool.name}`);
    };
  }

  get(toolName: string): unknown {
    return this.registered.get(toolName);
  }
}

/** Minimal fake of the Cordis context surface the plugin uses. */
class FakeDshContext {
  readonly tools = new FakeToolRegistry();
  readonly effects: (() => () => void)[] = [];
  private readonly disposers: (() => void)[] = [];

  constructor(readonly fs: FakeSvgFileGateway) {}

  effect(callback: () => () => void): void {
    this.effects.push(callback);
    this.disposers.push(callback());
  }

  disposeAll(): void {
    for (const dispose of this.disposers.splice(0).reverse()) dispose();
  }
}

const createContext = (): { ctx: FakeDshContext; plugin: DshPluginContext } => {
  const ctx = new FakeDshContext(new FakeSvgFileGateway());
  return { ctx, plugin: ctx as unknown as DshPluginContext };
};

/** A small, valid scene used to prove the tool reaches the injected host fs. */
const WIRED_ARGS: Record<string, unknown> = {
  path: 'wired.svg',
  width: 200,
  height: 100,
  elements: [
    { type: 'rect', x: 10, y: 10, width: 40, height: 20, fill: '#4a90d9' },
    { type: 'text', x: 10, y: 60, text: 'wired' },
  ],
};

/** Runs `body` while capturing console.log output. */
const captureLogs = async (body: () => void): Promise<string[]> => {
  const logs: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]): void => {
    logs.push(args.map(String).join(' '));
  };
  try {
    body();
  } finally {
    console.log = original;
  }
  return logs;
};

test('the plugin declares the official DSH entry points', () => {
  assert.equal(name, 'svgframe-svg-sketch');
  assert.deepEqual(inject, ['tools', 'fs']);
  assert.equal(typeof apply, 'function');
});

test('apply registers the single svg_sketch_create tool through one effect', () => {
  const { ctx, plugin } = createContext();
  apply(plugin, {});

  assert.deepEqual([...ctx.tools.registered.keys()], ['svg_sketch_create']);
  assert.equal(ctx.effects.length, 1);
  const tool = ctx.tools.get('svg_sketch_create') as DshToolDefinition | undefined;
  assert.ok(tool, 'svg_sketch_create must be registered');
  assert.equal(tool.name, 'svg_sketch_create');
  assert.equal(typeof tool.execute, 'function');
});

test('disposal releases the registration without residue', () => {
  const { ctx, plugin } = createContext();
  apply(plugin, { log: false });
  assert.equal(ctx.tools.registered.size, 1);

  ctx.disposeAll();
  assert.equal(ctx.tools.registered.size, 0);
  assert.equal(ctx.tools.get('svg_sketch_create'), undefined);
  assert.deepEqual(ctx.tools.events, [
    'register:svg_sketch_create',
    'unregister:svg_sketch_create',
  ]);
});

test('logging stays silent by default', async () => {
  const { ctx, plugin } = createContext();
  const logs = await captureLogs(() => {
    apply(plugin, {});
    ctx.disposeAll();
  });
  assert.deepEqual(logs, []);
});

test('log: true reports registration and residue-free disposal', async () => {
  const { ctx, plugin } = createContext();
  const logs = await captureLogs(() => {
    apply(plugin, { log: true });
    ctx.disposeAll();
  });
  assert.deepEqual(logs, [
    '[svgframe-svg-sketch] registered svg_sketch_create',
    '[svgframe-svg-sketch] disposed; registry-residue=none',
  ]);
});

test('the registered tool resolves and writes through the injected ctx.fs', async () => {
  const { ctx, plugin } = createContext();
  apply(plugin, {});
  const tool = ctx.tools.get('svg_sketch_create') as DshToolDefinition;
  assert.ok(tool);

  const summary = await tool.execute(WIRED_ARGS);
  assert.deepEqual(summary, {
    path: 'wired.svg',
    width: 200,
    height: 100,
    elements: 2,
  });

  // The path went through ctx.fs.resolve -> CtxFsSvgFileGateway, and the XML
  // reached ctx.fs.writeText -> the same in-memory host filesystem.
  assert.deepEqual(ctx.fs.resolved, ['wired.svg']);
  assert.equal(ctx.fs.writes.length, 1);
  const write = ctx.fs.writes[0]!;
  assert.equal(write.path, 'wired.svg');
  assert.equal(ctx.fs.files.get('wired.svg'), write.content);
  // The bundled renderer emits a standalone SVG element without an XML
  // declaration; the tool writes those bytes unchanged through ctx.fs.
  assert.match(
    write.content,
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="200" height="100" viewBox="0 0 200 100">/,
  );
  assert.match(write.content, /<rect [^>]*fill="#4a90d9"/);
  assert.match(write.content, />wired<\/text>/);
  assert.match(write.content, /<\/svg>$/);
});
