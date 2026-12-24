import assert from 'node:assert/strict';
import test from 'node:test';
import { SvgSketchPrompt } from '../src/SvgSketchPrompt.js';

test('builds a scene prompt that carries the user description and JSON contract', () => {
  const prompt = SvgSketchPrompt.build('画一张蓝色三层架构图');
  assert.match(prompt, /only one valid JSON object/i);
  assert.match(prompt, /"elements"/);
  assert.match(prompt, /画一张蓝色三层架构图$/);
});

test('rejects an empty drawing description', () => {
  assert.throws(() => SvgSketchPrompt.build('   '), /must not be empty/);
});

test('parses a plain JSON scene response', () => {
  const scene = SvgSketchPrompt.parse(
    '{"width":800,"height":600,"elements":[{"type":"rect","x":0,"y":0,"width":100,"height":50}]}',
  );
  assert.equal(scene.width, 800);
  assert.equal(scene.elements.length, 1);
});

test('extracts a fenced JSON scene from surrounding model commentary', () => {
  const scene = SvgSketchPrompt.parse(
    '这是图：\n```json\n{"width":320,"height":200,"elements":[]}\n```\n请查收。',
  );
  assert.equal(scene.width, 320);
  assert.equal(scene.elements.length, 0);
});

test('rejects a response without a JSON object', () => {
  assert.throws(() => SvgSketchPrompt.parse('我会为你画一张图。'), /JSON scene object/);
  assert.throws(() => SvgSketchPrompt.parse('   '), /empty response/);
});

test('surfaces invalid JSON as a clear error', () => {
  assert.throws(() => SvgSketchPrompt.parse('{"width": 800,}'), /valid JSON/);
});
