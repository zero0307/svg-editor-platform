import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { contrast, stylePreview } from '../src/stylePreview.js';
import { editNode } from '../src/directEdit.js';
import { elements, nativeGraph, parseSvg } from '../src/chartDocument.js';

const sample = (name: string) =>
  readFile(
    new URL('../../../../doc/evidence/dsh/presentation/' + name + '.svg', import.meta.url),
    'utf8',
  );
const element = (s: string, id: string) => parseSvg(s).ownerDocument!.getElementById(id)!;
const withoutPaint = (s: string) => s.replace(/ (fill|stroke|font-weight)="[^"]+"/g, '');

for (const file of ['cross-attention', 'Transformer', 'editorial']) {
  for (const style of ['jade', 'night', 'polish'] as const) {
    test(
      file + ' ' + style + ' changes paint only, keeps all connections and is idempotent',
      async () => {
        const before = await sample(file);
        const result = stylePreview(before, style);
        assert.equal(result.slide, style !== 'polish');
        assert.equal(result.skipped, 0);
        assert.notEqual(result.source, before);
        assert.equal(withoutPaint(result.source), withoutPaint(before));
        assert.equal(stylePreview(result.source, style).source, result.source);
        assert.deepEqual(await nativeGraph(result.source), await nativeGraph(before));
        for (const group of elements(parseSvg(result.source)).filter(
          (e) => e.getAttribute('data-dsh-role') === 'node',
        )) {
          const parts = elements(group);
          const bg = parts[0]!.getAttribute('fill')!;
          for (const row of parts.filter((e) => e.localName === 'text'))
            assert.ok(contrast(row.getAttribute('fill')!, bg) >= 4.5, row.textContent ?? '');
        }
      },
    );
  }
}
test('precision pass fixes low contrast without changing adjacent cards, canvas, icons or text', async () => {
  const raw = await sample('cross-attention');
  const before = await editNode(raw, 'context', { fill: '#fafafa' });
  const enhanced = stylePreview(before, 'polish', 'context');
  assert.equal(enhanced.corrected, 1);
  const text = element(enhanced.source, 'context-label').getAttribute('fill')!;
  assert.ok(contrast(text, '#FAFAFA') >= 4.5);
  assert.equal(enhanced.source.replace(text + '">上下文表示', '#FFFFFF">上下文表示'), before);
  assert.equal(stylePreview(raw, 'night', 'missing').source, raw);
  const one = stylePreview(raw, 'night', 'cross');
  assert.equal(one.slide, false);
  assert.equal(one.changed, 1);
  const exceptCard = (s: string) => s.replace(/<g id="cross"[^]*?<\/g>/, '');
  assert.equal(exceptCard(one.source), exceptCard(raw));
});
test('styled artwork retains gradients, CSS, patterns and shadow filters byte for byte', async () => {
  const illustrated = await sample('trials/ports-artwork-design');
  for (const mode of ['polish', 'jade', 'night'] as const) {
    assert.equal(stylePreview(illustrated, mode).source, illustrated);
  }
  const renamed = await editNode(illustrated, 'card-decoder-state', { label: '新解码状态' });
  assert.equal(renamed, illustrated.replace('>解码器状态</text>', '>新解码状态</text>'));
  const review = await sample('trials/review-without');
  const { source, corrected } = stylePreview(review, 'polish');
  assert.equal(corrected, 1);
  assert.equal(source.replace(/fill="#\w+">汇合双线确认/, 'fill="#6A7783">汇合双线确认'), review);
  assert.equal(stylePreview(review, 'night').source, review);
});
test('free artwork preserves single quotes, CRLF, markers and protected paint', async () => {
  const source = (
    await readFile(new URL('../../demo/dense-connectors.svg', import.meta.url), 'utf8')
  )
    .replaceAll('"', "'")
    .replaceAll('\n', '\r\n');
  const changed = stylePreview(source, 'night', 'node-in-a');
  assert.equal(changed.changed, 1);
  const omit = (s: string) => s.replace(/<g id='node-in-a'[^]*?<\/g>/, '');
  assert.equal(omit(changed.source), omit(source));
  assert.equal(stylePreview(changed.source, 'night', 'node-in-a').source, changed.source);
  for (const attr of [
    "fill='url(#tint)'",
    "style='fill:blue'",
    "fill='#123' opacity='.5'",
    "fill='#123' filter='url(#blur)'",
  ]) {
    const protectedSvg = source.replace("fill='#d8e8ed'", attr);
    assert.equal(stylePreview(protectedSvg, 'night', 'node-in-a').source, protectedSvg);
  }
});
test('moving and reflowing a box preserve author-defined subtitle ink, font and weight', async () => {
  const raw = (await sample('Transformer')).replace(
    /(<text id="dec-cross-label-2".*?)>Cross-Attention/,
    (_m, row: string) =>
      row
        .replace('#493875', '#735391')
        .replace('400', '500')
        .replace('12.75', '12')
        .replace('Inter,', 'Georgia,') + '>Cross-Attention',
  );
  const check = (s: string) => {
    const row = elements(element(s, 'dec-cross')).find((e) => e.textContent === 'Cross-Attention')!;
    assert.equal(row.getAttribute('fill'), '#735391');
    assert.equal(row.getAttribute('font-weight'), '500');
    assert.ok(row.getAttribute('font-family')!.startsWith('Georgia,'));
    assert.ok(Number(row.getAttribute('font-size')) <= 12);
  };
  check(raw);
  const enlarged = await editNode(raw, 'dec-cross', {
    bounds: { x: 538, y: 472, width: 242, height: 56 },
  });
  check(enlarged);
  assert.equal(element(enlarged, 'dec-cross-label-2').getAttribute('x'), '659');
  check(await editNode(raw, 'dec-cross', { label: '这是需要换行排版的注意力模块中文长标题' }));
});
test('styled slides remain editable with distinct Q and KV port inks', async () => {
  const before = stylePreview(await sample('cross-attention'), 'night').source;
  const after = await editNode(before, 'cross', {
    bounds: { x: 242, y: 145, width: 136, height: 108 },
  });
  assert.deepEqual(await nativeGraph(after), await nativeGraph(before));
  for (const letter of ['Q', 'K', 'V']) {
    const ink = (s: string) =>
      elements(parseSvg(s))
        .find((e) => e.localName === 'text' && e.textContent === letter)!
        .getAttribute('fill');
    assert.equal(ink(after), ink(before));
  }
  assert.notEqual(
    element(after, 'q').getElementsByTagName('line')[0]!.getAttribute('stroke'),
    element(after, 'kv').getElementsByTagName('line')[0]!.getAttribute('stroke'),
  );
});
