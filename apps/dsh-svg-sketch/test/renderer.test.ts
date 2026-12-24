import assert from 'node:assert/strict';
import test from 'node:test';
import { SvgSceneRenderer } from '../src/SvgSceneRenderer.js';
import type { SketchScene } from '../src/SketchScene.js';

const renderer = new SvgSceneRenderer();

/** Build a scene around arbitrary (possibly invalid) elements for runtime validation tests. */
function sceneWith(
  elements: readonly unknown[],
  overrides: Readonly<Record<string, unknown>> = {},
): SketchScene {
  return { width: 100, height: 100, elements, ...overrides } as unknown as SketchScene;
}

test('renders a basic scene with deterministic attribute order and counts elements', () => {
  const scene: SketchScene = {
    width: 200,
    height: 100,
    elements: [
      {
        type: 'rect',
        id: 'box',
        x: 10,
        y: 20,
        width: 60,
        height: 40,
        rx: 4,
        ry: 6,
        fill: '#f4a261',
        stroke: '#264653',
        strokeWidth: 2,
        opacity: 0.9,
      },
      { type: 'circle', cx: 100, cy: 50, r: 20, fill: 'none', stroke: 'teal' },
      { type: 'ellipse', cx: 140, cy: 50, rx: 25, ry: 10 },
      { type: 'line', x1: 0, y1: 0, x2: 20, y2: 30, stroke: '#000' },
    ],
  };
  const result = renderer.render(scene);
  assert.equal(result.elements, 4);
  assert.equal(
    result.svg,
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">',
      '  <rect id="box" x="10" y="20" width="60" height="40" rx="4" ry="6" fill="#f4a261" stroke="#264653" stroke-width="2" opacity="0.9"/>',
      '  <circle cx="100" cy="50" r="20" fill="none" stroke="teal"/>',
      '  <ellipse cx="140" cy="50" rx="25" ry="10"/>',
      '  <line x1="0" y1="0" x2="20" y2="30" stroke="#000"/>',
      '</svg>',
    ].join('\n'),
  );
  assert.ok(!result.svg.startsWith('<?xml'), 'the output has no XML declaration');
  assert.equal(renderer.render(scene).svg, result.svg, 'rendering is deterministic');

  const partialCorner = renderer.render(
    sceneWith([{ type: 'rect', x: -0, y: 1.5, width: 10, height: 10, rx: 2 }]),
  );
  assert.ok(
    partialCorner.svg.includes('  <rect x="0" y="1.5" width="10" height="10" rx="2"/>'),
    'rx and ry are independently optional and -0 is formatted as 0',
  );
});

test('escapes XML text and every string attribute value', () => {
  const scene: SketchScene = {
    width: 320,
    height: 80,
    background: '#fff" onload="alert(1)',
    elements: [
      {
        type: 'text',
        id: 'quote" & <tag>',
        x: 8,
        y: 24,
        text: '<script>alert("x" & \'y\')</script>',
        fontFamily: '"Open Sans", \'A&B <x>\'',
        fill: 'red" onload="alert(1)',
      },
      { type: 'path', d: 'M 0 0 L 10 10', stroke: '#333" onclick="boom' },
    ],
  };
  const { svg } = renderer.render(scene);
  assert.ok(svg.includes('fill="#fff&quot; onload=&quot;alert(1)"'));
  assert.ok(svg.includes('id="quote&quot; &amp; &lt;tag&gt;"'));
  assert.ok(svg.includes('&lt;script&gt;alert(&quot;x&quot; &amp; &apos;y&apos;)&lt;/script&gt;'));
  assert.ok(svg.includes('font-family="&quot;Open Sans&quot;, &apos;A&amp;B &lt;x&gt;&apos;"'));
  assert.ok(svg.includes('fill="red&quot; onload=&quot;alert(1)"'));
  assert.ok(svg.includes('stroke="#333&quot; onclick=&quot;boom"'));
  assert.ok(!svg.includes('<script>'), 'escaped text never becomes a real element');
  assert.ok(!svg.includes(' onload="alert'));
  assert.ok(!svg.includes(' onclick="boom'));
});

test('renders text content and optional typography attributes', () => {
  const scene: SketchScene = {
    width: 300,
    height: 100,
    elements: [
      {
        type: 'text',
        id: 'title',
        x: 150,
        y: 30,
        text: 'Hello SVG',
        fontSize: 24,
        fontFamily: 'Inter, sans-serif',
        fontWeight: 'bold',
        textAnchor: 'middle',
        fill: '#222',
        stroke: '#fff',
        strokeWidth: 0.5,
        opacity: 0.8,
      },
      { type: 'text', x: 1, y: 2, text: 'weight number', fontWeight: 700 },
      { type: 'text', x: 1, y: 2, text: 'weight string', fontWeight: '650' },
      { type: 'text', x: 1, y: 2, text: 'keyword', fontWeight: 'Lighter', textAnchor: 'end' },
      { type: 'text', x: 1, y: 2, text: 'start', textAnchor: 'start' },
    ],
  };
  const { svg, elements } = renderer.render(scene);
  assert.equal(elements, 5);
  assert.ok(
    svg.includes(
      '  <text id="title" x="150" y="30" font-size="24" font-family="Inter, sans-serif" font-weight="bold" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="0.5" opacity="0.8">Hello SVG</text>',
    ),
  );
  assert.ok(svg.includes('  <text x="1" y="2" font-weight="700">weight number</text>'));
  assert.ok(svg.includes('  <text x="1" y="2" font-weight="650">weight string</text>'));
  assert.ok(
    svg.includes('  <text x="1" y="2" font-weight="lighter" text-anchor="end">keyword</text>'),
  );
  assert.ok(svg.includes('  <text x="1" y="2" text-anchor="start">start</text>'));
});

test('renders paths and canonicalized polyline/polygon points', () => {
  const scene: SketchScene = {
    width: 100,
    height: 100,
    elements: [
      {
        type: 'path',
        id: 'curve',
        d: 'M 0 0 C 10 10 20 10 30 0',
        fill: 'none',
        stroke: '#333',
      },
      { type: 'polyline', points: '0,0 10,10 20,0', fill: 'none', stroke: '#333' },
      { type: 'polygon', points: '10, 20  30 40\t50,60', fill: '#fff' },
      { type: 'polyline', points: '1e2,.5 -1.5,+2.' },
      { type: 'path', d: 'M0 0h10v10z' },
    ],
  };
  const { svg, elements } = renderer.render(scene);
  assert.equal(elements, 5);
  assert.ok(
    svg.includes('  <path id="curve" d="M 0 0 C 10 10 20 10 30 0" fill="none" stroke="#333"/>'),
  );
  assert.ok(svg.includes('  <polyline points="0,0 10,10 20,0" fill="none" stroke="#333"/>'));
  assert.ok(svg.includes('  <polygon points="10,20 30,40 50,60" fill="#fff"/>'));
  assert.ok(svg.includes('  <polyline points="100,0.5 -1.5,2"/>'));
  assert.ok(svg.includes('  <path d="M0 0h10v10z"/>'));
});

test('draws an optional background rectangle behind the elements without counting it', () => {
  const scene: SketchScene = {
    width: 120,
    height: 60,
    background: '#fdf6e3',
    elements: [{ type: 'circle', cx: 60, cy: 30, r: 10, fill: '#2a9d8f' }],
  };
  const result = renderer.render(scene);
  assert.equal(
    result.svg,
    [
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60">',
      '  <rect x="0" y="0" width="120" height="60" fill="#fdf6e3"/>',
      '  <circle cx="60" cy="30" r="10" fill="#2a9d8f"/>',
      '</svg>',
    ].join('\n'),
  );
  assert.equal(result.elements, 1, 'the background rectangle is not a scene element');

  const plain = renderer.render({ width: 120, height: 60, elements: [] });
  assert.equal(
    plain.svg,
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60">\n</svg>',
  );
  assert.equal(plain.elements, 0);
  assert.ok(!plain.svg.includes('<rect'), 'no background is emitted when none is requested');
});

test('rejects non-finite and out-of-range numeric geometry', () => {
  assert.throws(
    () => renderer.render(sceneWith([], { width: 0 })),
    /width must be a finite number greater than 0/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { width: Number.NaN })),
    /width must be a finite number/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { width: '100' })),
    /width must be a finite number/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { height: Number.POSITIVE_INFINITY })),
    /height must be a finite number/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { height: -5 })),
    /height must be a finite number greater than 0/,
  );

  const cases: readonly [label: string, element: unknown, pattern: RegExp][] = [
    [
      'rect width zero',
      { type: 'rect', x: 0, y: 0, width: 0, height: 10 },
      /elements\[0\] \(rect\): width must be a finite number greater than 0/,
    ],
    [
      'rect height negative',
      { type: 'rect', x: 0, y: 0, width: 10, height: -1 },
      /height must be a finite number greater than 0/,
    ],
    [
      'rect x NaN',
      { type: 'rect', x: Number.NaN, y: 0, width: 10, height: 10 },
      /x must be a finite number/,
    ],
    [
      'rect y Infinity',
      { type: 'rect', x: 0, y: Number.POSITIVE_INFINITY, width: 10, height: 10 },
      /y must be a finite number/,
    ],
    [
      'rect x numeric string',
      { type: 'rect', x: '0', y: 0, width: 10, height: 10 },
      /x must be a finite number/,
    ],
    [
      'rect rx negative',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, rx: -1 },
      /rx must be a finite number greater than or equal to 0/,
    ],
    [
      'rect ry NaN',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, ry: Number.NaN },
      /ry must be a finite number/,
    ],
    [
      'rect strokeWidth zero',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, strokeWidth: 0 },
      /strokeWidth must be a finite number greater than 0/,
    ],
    [
      'rect strokeWidth negative',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, strokeWidth: -2 },
      /strokeWidth must be a finite number greater than 0/,
    ],
    [
      'rect opacity above 1',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, opacity: 1.01 },
      /opacity must be a finite number between 0 and 1/,
    ],
    [
      'rect opacity below 0',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, opacity: -0.01 },
      /opacity must be a finite number between 0 and 1/,
    ],
    [
      'rect opacity NaN',
      { type: 'rect', x: 0, y: 0, width: 10, height: 10, opacity: Number.NaN },
      /opacity must be a finite number/,
    ],
    [
      'circle radius zero',
      { type: 'circle', cx: 0, cy: 0, r: 0 },
      /r must be a finite number greater than 0/,
    ],
    [
      'circle cx NaN',
      { type: 'circle', cx: Number.NaN, cy: 0, r: 10 },
      /cx must be a finite number/,
    ],
    [
      'ellipse rx negative',
      { type: 'ellipse', cx: 0, cy: 0, rx: -2, ry: 5 },
      /rx must be a finite number greater than 0/,
    ],
    [
      'ellipse ry zero',
      { type: 'ellipse', cx: 0, cy: 0, rx: 5, ry: 0 },
      /ry must be a finite number greater than 0/,
    ],
    [
      'line x1 Infinity',
      { type: 'line', x1: Number.POSITIVE_INFINITY, y1: 0, x2: 1, y2: 1 },
      /x1 must be a finite number/,
    ],
    [
      'line y2 NaN',
      { type: 'line', x1: 0, y1: 0, x2: 1, y2: Number.NaN },
      /y2 must be a finite number/,
    ],
    ['text x NaN', { type: 'text', x: Number.NaN, y: 0, text: 'x' }, /x must be a finite number/],
    [
      'text fontSize zero',
      { type: 'text', x: 0, y: 0, text: 'x', fontSize: 0 },
      /fontSize must be a finite number greater than 0/,
    ],
    [
      'text fontSize negative',
      { type: 'text', x: 0, y: 0, text: 'x', fontSize: -4 },
      /fontSize must be a finite number greater than 0/,
    ],
  ];
  for (const [label, element, pattern] of cases) {
    assert.throws(() => renderer.render(sceneWith([element])), pattern, label);
  }
});

test('rejects duplicate, empty, and non-string ids', () => {
  assert.throws(
    () =>
      renderer.render(
        sceneWith([
          { type: 'circle', id: 'node', cx: 1, cy: 1, r: 1 },
          { type: 'rect', id: 'node', x: 0, y: 0, width: 1, height: 1 },
        ]),
      ),
    /elements\[1\] \(rect\): duplicate id "node" \(already used by elements\[0\]\)/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'circle', id: '', cx: 1, cy: 1, r: 1 }])),
    /id must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'circle', id: '   ', cx: 1, cy: 1, r: 1 }])),
    /id must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'circle', id: 7, cx: 1, cy: 1, r: 1 }])),
    /id must be a non-empty string/,
  );
  const unique = renderer.render(
    sceneWith([
      { type: 'circle', id: 'a', cx: 1, cy: 1, r: 1 },
      { type: 'circle', id: 'b', cx: 2, cy: 2, r: 1 },
    ]),
  );
  assert.equal(unique.elements, 2);
  assert.ok(unique.svg.includes('id="a"') && unique.svg.includes('id="b"'));
});

test('rejects missing, malformed, odd-count, and non-finite points', () => {
  const cases: readonly [label: string, points: unknown, pattern: RegExp][] = [
    ['empty string', '', /points must be a non-empty string/],
    ['whitespace only', ' \t\n ', /points must be a non-empty string/],
    ['non-string', [{ x: 1 }], /points must be a non-empty string/],
    ['odd coordinate count', '10,20 30', /even number of coordinates \(found 3\)/],
    ['single stray coordinate', '10', /even number of coordinates \(found 1\)/],
    ['non-numeric token', '10,20 abc,40', /points must contain finite numbers/],
    ['double comma', '10,,20 30,40', /points must contain finite numbers/],
    ['trailing comma', '10,20,30,', /points must contain finite numbers/],
    ['semicolon separator', '10,20;30,40', /points must contain finite numbers/],
    ['overflowing exponent', '1e999,20', /not finite/],
    ['NaN token', 'NaN,20', /points must contain finite numbers/],
  ];
  for (const [label, points, pattern] of cases) {
    assert.throws(
      () => renderer.render(sceneWith([{ type: 'polyline', points }])),
      pattern,
      `polyline: ${label}`,
    );
    assert.throws(
      () => renderer.render(sceneWith([{ type: 'polygon', points }])),
      pattern,
      `polygon: ${label}`,
    );
  }
  const valid = renderer.render(sceneWith([{ type: 'polyline', points: '5,6' }]));
  assert.ok(valid.svg.includes('<polyline points="5,6"/>'));
});

test('rejects empty path data and invalid text fields', () => {
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'path', d: '' }])),
    /elements\[0\] \(path\): d must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'path', d: ' \n\t ' }])),
    /d must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'path' }])),
    /d must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'text', x: 0, y: 0, text: '' }])),
    /text must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'text', x: 0, y: 0, text: ' \n\t ' }])),
    /text must be a non-empty string/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'text', x: 0, y: 0 }])),
    /text must be a non-empty string/,
  );

  const base = { type: 'text', x: 0, y: 0, text: 'x' };
  const cases: readonly [label: string, element: unknown, pattern: RegExp][] = [
    [
      'unknown textAnchor',
      { ...base, textAnchor: 'justify' },
      /textAnchor must be one of "start", "middle", or "end"/,
    ],
    [
      'untrimmed textAnchor',
      { ...base, textAnchor: 'middle ' },
      /textAnchor must be one of "start", "middle", or "end"/,
    ],
    ['null textAnchor', { ...base, textAnchor: null }, /textAnchor must be one of/],
    ['fontWeight zero', { ...base, fontWeight: 0 }, /fontWeight must be a number from 1 to 1000/],
    [
      'fontWeight too large',
      { ...base, fontWeight: 1001 },
      /fontWeight must be a number from 1 to 1000/,
    ],
    [
      'fontWeight NaN',
      { ...base, fontWeight: Number.NaN },
      /fontWeight must be a number from 1 to 1000/,
    ],
    [
      'fontWeight keyword',
      { ...base, fontWeight: 'heavy' },
      /fontWeight must be a number from 1 to 1000/,
    ],
    ['fontWeight empty', { ...base, fontWeight: '' }, /fontWeight must be a number from 1 to 1000/],
    [
      'fontWeight boolean',
      { ...base, fontWeight: true },
      /fontWeight must be a number from 1 to 1000/,
    ],
    ['empty fontFamily', { ...base, fontFamily: '' }, /fontFamily must be a non-empty string/],
    ['non-string fontFamily', { ...base, fontFamily: 12 }, /fontFamily must be a non-empty string/],
  ];
  for (const [label, element, pattern] of cases) {
    assert.throws(() => renderer.render(sceneWith([element])), pattern, label);
  }
});

test('rejects unknown fields, wrong-type fields, and invalid element types', () => {
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'rect', x: 0, y: 0, width: 10, height: 10, r: 5 }])),
    /unsupported field "r" for rect/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'circle', cx: 0, cy: 0, r: 5, points: '0,0 1,1' }])),
    /unsupported field "points" for circle/,
  );
  assert.throws(
    () =>
      renderer.render(
        sceneWith([{ type: 'rect', x: 0, y: 0, width: 10, height: 10, onclick: 'alert(1)' }]),
      ),
    /unsupported field "onclick" for rect/,
  );
  assert.throws(
    () =>
      renderer.render(
        sceneWith([{ type: 'rect', x: 0, y: 0, width: 10, height: 10, onload: 'alert(1)' }]),
      ),
    /unsupported field "onload" for rect/,
  );
  assert.throws(
    () =>
      renderer.render(sceneWith([{ type: 'circle', cx: 0, cy: 0, r: 5, textAnchor: 'middle' }])),
    /unsupported field "textAnchor" for circle/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'path', d: 'M0 0', points: '0,0 1,1' }])),
    /unsupported field "points" for path/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'line', x1: 0, y1: 0, x2: 1, y2: 1, d: 'M0 0' }])),
    /unsupported field "d" for line/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { title: 'extra' })),
    /unsupported field "title" for scene/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'image', href: 'x' }])),
    /type must be one of/,
  );
  assert.throws(() => renderer.render(sceneWith([{ x: 0, y: 0 }])), /type must be one of/);
  assert.throws(
    () => renderer.render(sceneWith(['not an element'])),
    /element must be an object with a string type/,
  );
  assert.throws(
    () => renderer.render(sceneWith([], { elements: 'not an array' })),
    /elements must be an array/,
  );
  assert.throws(() => renderer.render(null as unknown as SketchScene), /scene must be an object/);
});

test('rejects characters that XML 1.0 cannot represent', () => {
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'text', x: 0, y: 0, text: 'bad\u0000text' }])),
    /text contains a character that is not allowed in XML/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'circle', id: 'bad\u0007id', cx: 0, cy: 0, r: 1 }])),
    /id contains a character that is not allowed in XML/,
  );
  assert.throws(
    () => renderer.render(sceneWith([{ type: 'text', x: 0, y: 0, text: 'lone \ud800 surrogate' }])),
    /text contains an unpaired surrogate/,
  );
});
