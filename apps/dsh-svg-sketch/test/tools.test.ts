import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DshToolDefinition } from '../src/DshContracts.js';
import { createToolDefinitions } from '../src/ToolDefinitions.js';
import { FakeSvgFileGateway } from './FakeSvgFileGateway.js';

const sketchTool = (gateway: FakeSvgFileGateway): DshToolDefinition => {
  const tools = createToolDefinitions(gateway);
  assert.equal(tools.length, 1);
  const found = tools.find((candidate) => candidate.name === 'svg_sketch_create');
  assert.ok(found, 'svg_sketch_create must be defined');
  return found;
};

/**
 * A scene with a rounded rect, an escaped text label and a bezier path, plus
 * an optional background and every common style field.
 */
const VALID_ARGS: Record<string, unknown> = {
  path: 'artifacts/hello.svg',
  width: 800,
  height: 600,
  background: '#f8fafc',
  elements: [
    {
      type: 'rect',
      id: 'card',
      x: 80,
      y: 80,
      width: 360,
      height: 200,
      rx: 24,
      fill: '#2563eb',
      stroke: '#0f172a',
      strokeWidth: 2,
      opacity: 0.9,
    },
    {
      type: 'text',
      id: 'title',
      x: 260,
      y: 188,
      text: 'Hello & <SVG>',
      fontSize: 40,
      fontFamily: 'Georgia, serif',
      fontWeight: 'bold',
      textAnchor: 'middle',
      fill: '#ffffff',
    },
    {
      type: 'path',
      id: 'wave',
      d: 'M 480 320 C 520 200 600 240 680 160',
      fill: 'none',
      stroke: '#f97316',
      strokeWidth: 6,
    },
  ],
};

const EXPECTED_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">',
  '  <rect x="0" y="0" width="800" height="600" fill="#f8fafc"/>',
  '  <rect id="card" x="80" y="80" width="360" height="200" rx="24" fill="#2563eb" stroke="#0f172a" stroke-width="2" opacity="0.9"/>',
  '  <text id="title" x="260" y="188" font-size="40" font-family="Georgia, serif" font-weight="bold" text-anchor="middle" fill="#ffffff">Hello &amp; &lt;SVG&gt;</text>',
  '  <path id="wave" d="M 480 320 C 520 200 600 240 680 160" fill="none" stroke="#f97316" stroke-width="6"/>',
  '</svg>',
].join('\n');

test('the single tool exposes its input and output contract', () => {
  const tools = createToolDefinitions(new FakeSvgFileGateway());
  assert.ok(Object.isFrozen(tools), 'the returned tool list must be frozen');
  assert.equal(tools.length, 1);
  const [tool] = tools;
  assert.ok(tool);
  assert.equal(tool.name, 'svg_sketch_create');

  assert.deepEqual(Object.keys(tool.parameters), [
    'path',
    'width',
    'height',
    'background',
    'elements',
  ]);
  assert.equal(tool.parameters['path']?.required, true);
  assert.equal(tool.parameters['width']?.required, true);
  assert.equal(tool.parameters['height']?.required, true);
  assert.equal(tool.parameters['background']?.required, undefined);
  assert.equal(tool.parameters['elements']?.required, true);

  assert.equal(tool.output.schema.type, 'object');
  assert.equal(tool.output.schema.additionalProperties, false);
  assert.deepEqual(tool.output.schema.required, ['path', 'width', 'height', 'elements']);
});

test('a valid rect/text/path scene is written, summarized and serialized as SVG', async () => {
  const gateway = new FakeSvgFileGateway();
  const tool = sketchTool(gateway);

  const summary = await tool.execute(VALID_ARGS);
  assert.deepEqual(summary, {
    path: 'artifacts/hello.svg',
    width: 800,
    height: 600,
    elements: 3,
  });

  // The destination and content travelled through the injected gateway once.
  assert.deepEqual(gateway.resolved, ['artifacts/hello.svg']);
  assert.equal(gateway.files.size, 1);
  assert.equal(gateway.writes.length, 1);
  assert.deepEqual(gateway.writes[0], {
    path: 'artifacts/hello.svg',
    content: EXPECTED_SVG,
  });
  assert.equal(gateway.files.get('artifacts/hello.svg'), EXPECTED_SVG);

  // Shape geometry, paint order, the background and XML escaping all survive
  // the tool boundary; the background is not counted as a scene element.
  assert.ok(EXPECTED_SVG.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(EXPECTED_SVG.endsWith('</svg>'));
  assert.ok(EXPECTED_SVG.indexOf('fill="#f8fafc"') < EXPECTED_SVG.indexOf('id="card"'));
  assert.ok(EXPECTED_SVG.indexOf('id="card"') < EXPECTED_SVG.indexOf('id="title"'));
  assert.ok(EXPECTED_SVG.indexOf('id="title"') < EXPECTED_SVG.indexOf('id="wave"'));
  assert.match(EXPECTED_SVG, /Hello &amp; &lt;SVG&gt;/);
  assert.doesNotMatch(EXPECTED_SVG, /Hello & <SVG>/);
});

test('the output renderer reports the created path and scene counts', async () => {
  const gateway = new FakeSvgFileGateway();
  const tool = sketchTool(gateway);
  const summary = await tool.execute(VALID_ARGS);

  assert.deepEqual(tool.output.render(VALID_ARGS, summary), [
    {
      type: 'text',
      text: 'created artifacts/hello.svg: canvas 800x600, 3 elements',
    },
  ]);
});

test('all eight supported element kinds pass tool validation and appear in the SVG', async () => {
  const gateway = new FakeSvgFileGateway();
  const tool = sketchTool(gateway);

  const summary = await tool.execute({
    path: 'kinds.svg',
    width: 420,
    height: 300,
    elements: [
      { type: 'rect', id: 'box', x: 10, y: 10, width: 60, height: 40, rx: 4, fill: '#e0f2fe' },
      { type: 'circle', id: 'dot', cx: 110, cy: 30, r: 16, fill: '#f97316' },
      { type: 'ellipse', id: 'oval', cx: 170, cy: 30, rx: 24, ry: 12, fill: '#22c55e' },
      {
        type: 'line',
        id: 'rule',
        x1: 10,
        y1: 70,
        x2: 400,
        y2: 70,
        stroke: '#334155',
        strokeWidth: 1,
      },
      {
        type: 'polyline',
        id: 'zigzag',
        points: '20,100 60,140 100,100',
        fill: 'none',
        stroke: '#7c3aed',
      },
      { type: 'polygon', id: 'badge', points: '140,100 180,100 160,140', fill: '#fde68a' },
      {
        type: 'path',
        id: 'curve',
        d: 'M 230 140 C 250 80 300 180 340 110',
        fill: 'none',
        stroke: '#2563eb',
      },
      {
        type: 'text',
        id: 'caption',
        x: 210,
        y: 220,
        text: 'All eight kinds',
        textAnchor: 'middle',
        fontSize: 18,
      },
    ],
  });

  assert.deepEqual(summary, { path: 'kinds.svg', width: 420, height: 300, elements: 8 });
  const svg = gateway.files.get('kinds.svg');
  assert.ok(svg, 'the SVG must be written');
  for (const tag of ['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text']) {
    assert.match(svg, new RegExp(`<${tag}\\b`), `${tag} must be serialized`);
  }
  assert.match(
    svg,
    /<polyline id="zigzag" points="20,100 60,140 100,100" fill="none" stroke="#7c3aed"\/>/,
  );
  assert.match(
    svg,
    /<text id="caption" x="210" y="220" font-size="18" text-anchor="middle">All eight kinds<\/text>/,
  );
});

test('invalid arguments are rejected before any filesystem access', async () => {
  const gateway = new FakeSvgFileGateway();
  const tool = sketchTool(gateway);

  const missingWidth: Record<string, unknown> = { ...VALID_ARGS };
  delete missingWidth['width'];
  const missingElements: Record<string, unknown> = { ...VALID_ARGS };
  delete missingElements['elements'];

  const twoBoxes = (elements: readonly unknown[]): Record<string, unknown> => ({
    ...VALID_ARGS,
    elements,
  });
  const cases: readonly {
    label: string;
    args: Record<string, unknown>;
    expected: RegExp;
  }[] = [
    {
      label: 'empty path',
      args: { ...VALID_ARGS, path: '   ' },
      expected: /Invalid svg_sketch_create arguments: path must be a non-empty string/,
    },
    {
      label: 'missing width',
      args: missingWidth,
      expected: /width must be a finite number greater than 0/,
    },
    {
      label: 'zero width',
      args: { ...VALID_ARGS, width: 0 },
      expected: /width must be a finite number greater than 0/,
    },
    {
      label: 'NaN height',
      args: { ...VALID_ARGS, height: Number.NaN },
      expected: /height must be a finite number greater than 0/,
    },
    {
      label: 'missing elements',
      args: missingElements,
      expected: /elements must be an array/,
    },
    {
      label: 'non-array elements',
      args: { ...VALID_ARGS, elements: 'rect' },
      expected: /elements must be an array/,
    },
    {
      label: 'unsupported top-level argument',
      args: { ...VALID_ARGS, filename: 'ignored.svg' },
      expected: /unsupported argument "filename"/,
    },
    {
      label: 'element that is not an object',
      args: { ...VALID_ARGS, elements: [null] },
      expected: /elements\[0\] must be an object with a string type/,
    },
    {
      label: 'unknown element type',
      args: { ...VALID_ARGS, elements: [{ type: 'triangle', x: 0, y: 0 }] },
      expected: /elements\[0\]: type must be one of/,
    },
    {
      label: 'unsupported field on an element',
      args: {
        ...VALID_ARGS,
        elements: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, radius: 2 }],
      },
      expected: /elements\[0\] \(rect\): unsupported field "radius" for rect/,
    },
    {
      label: 'rect missing its height',
      args: { ...VALID_ARGS, elements: [{ type: 'rect', x: 0, y: 0, width: 10 }] },
      expected: /elements\[0\] \(rect\): height must be a finite number greater than 0/,
    },
    {
      label: 'circle with a negative radius',
      args: { ...VALID_ARGS, elements: [{ type: 'circle', cx: 0, cy: 0, r: -1 }] },
      expected: /elements\[0\] \(circle\): r must be a finite number greater than 0/,
    },
    {
      label: 'empty path data',
      args: { ...VALID_ARGS, elements: [{ type: 'path', d: '  ' }] },
      expected: /elements\[0\] \(path\): d must be a non-empty string/,
    },
    {
      label: 'whitespace text',
      args: { ...VALID_ARGS, elements: [{ type: 'text', x: 0, y: 10, text: ' ' }] },
      expected: /elements\[0\] \(text\): text must be a non-empty string/,
    },
    {
      label: 'odd coordinate count in polyline points',
      args: { ...VALID_ARGS, elements: [{ type: 'polyline', points: '1,2 3' }] },
      expected: /even number of coordinates \(found 3\)/,
    },
    {
      label: 'opacity above one',
      args: {
        ...VALID_ARGS,
        elements: [{ type: 'rect', x: 0, y: 0, width: 10, height: 10, opacity: 2 }],
      },
      expected: /opacity must be a finite number between 0 and 1/,
    },
    {
      label: 'duplicate ids',
      args: twoBoxes([
        { type: 'rect', id: 'box', x: 0, y: 0, width: 10, height: 10 },
        { type: 'rect', id: 'box', x: 20, y: 0, width: 10, height: 10 },
      ]),
      expected: /duplicate id "box" \(already used by elements\[0\]\)/,
    },
  ];

  for (const invalid of cases) {
    await assert.rejects(
      () => tool.execute(invalid.args),
      invalid.expected,
      `case "${invalid.label}" must be rejected by the expected message`,
    );
  }

  // No attempt resolved, rendered to disk, or partially wrote a destination.
  assert.equal(gateway.resolved.length, 0);
  assert.equal(gateway.writes.length, 0);
  assert.equal(gateway.files.size, 0);
});

test('gateway resolve and write failures propagate without partial files', async () => {
  const resolveFailure = new Error('resolve denied by policy');
  const resolveGateway = new FakeSvgFileGateway();
  resolveGateway.failResolve = resolveFailure;
  const resolveTool = sketchTool(resolveGateway);

  await assert.rejects(
    () => resolveTool.execute(VALID_ARGS),
    (caught: unknown) => {
      assert.strictEqual(caught, resolveFailure);
      return true;
    },
  );
  assert.deepEqual(resolveGateway.resolved, ['artifacts/hello.svg']);
  assert.equal(resolveGateway.writes.length, 0);
  assert.equal(resolveGateway.files.size, 0);

  const writeFailure = new Error('disk full');
  const writeGateway = new FakeSvgFileGateway();
  writeGateway.failWrite = writeFailure;
  const writeTool = sketchTool(writeGateway);

  await assert.rejects(
    () => writeTool.execute(VALID_ARGS),
    (caught: unknown) => {
      assert.strictEqual(caught, writeFailure);
      return true;
    },
  );
  assert.deepEqual(writeGateway.resolved, ['artifacts/hello.svg']);
  assert.equal(writeGateway.writes.length, 0, 'a failed write must not be recorded');
  assert.equal(writeGateway.files.size, 0, 'a failed write must not leave content behind');
});

test('an aborted signal stops the call before rendering or filesystem access', async () => {
  const gateway = new FakeSvgFileGateway();
  const tool = sketchTool(gateway);
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    () => tool.execute(VALID_ARGS, { signal: controller.signal }),
    (caught: unknown) => {
      assert.equal((caught as { name?: string }).name, 'AbortError');
      return true;
    },
  );
  assert.equal(gateway.resolved.length, 0);
  assert.equal(gateway.writes.length, 0);
  assert.equal(gateway.files.size, 0);
});
