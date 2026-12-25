import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createApplication } from '@svgframe/cli';
import { FakeFileStore } from '@svgframe/core';

const configPath = resolve('plugins.config.json');
const transcript = resolve('doc/transcript/box-roundtrip.txt');
const entry = resolve('apps/cli/dist/main.js');

async function replay(cwd: string, args: string[]) {
  const run = spawnSync(process.execPath, [entry, '--script', transcript, ...args], {
    cwd,
    timeout: 10_000,
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr.toString() || run.stdout.toString());
  assert.equal(run.stderr.length, 0);

  // 第二份 SVG 来自重新读入的文档，能检出反序列化丢失类型或重复转义。
  const saved = await readFile(join(cwd, 'nested.svg'));
  assert.deepEqual(await readFile(join(cwd, 'roundtrip.svg')), saved);
  return { stdout: run.stdout, saved };
}

test('A/B preserve nested boxes across SVG read, queries, undo and redo', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'svg-box-roundtrip-'));
  try {
    const a = await replay(cwd, []);
    // dir 会列出当前目录。两轮复用同一路径，并在 B 启动前清除 A 的产物。
    await unlink(join(cwd, 'nested.svg'));
    await unlink(join(cwd, 'roundtrip.svg'));
    const b = await replay(cwd, ['--config', configPath]);
    assert.deepEqual(b, a);

    const output = a.stdout.toString('utf8');
    assert.match(output, /^read nested\.svg \(6 elements\)$/m);
    assert.match(output, /^rect: 2  text: 2  \(total 4, containers 2\)$/m);
    assert.match(output, /^\[FILE\]  nested\.svg$/m);
    assert.match(output, /^redone: box#inner label updated: "待确认"$/m);
    // 两种装配即便同时出错也可能输出相同，因此单独验证保存点和祖先星号。
    for (const row of ['svg (800x600)', '└── g#outer (box)', '    └── g#inner (box)']) {
      assert.deepEqual(
        output.split('\n').filter((line) => line.startsWith(row)),
        [row, row + ' *', row + ' *', row],
      );
    }
    assert.match(a.saved.toString('utf8'), /fill="#f5a623"/);
    assert.match(a.saved.toString('utf8'), />复核 &amp; &lt;通过&gt;<\/text>/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test('an SVG saved without box support recovers both nested boxes when re-enabled', async () => {
  const files = new FakeFileStore();
  files.files.set('input.svg', await readFile('test/fixtures/svg/box-roundtrip.svg', 'utf8'));
  const plain = await createApplication({ files, embeddedPlugins: [] });
  await plain.session.read('input.svg');
  for (const id of ['n1', 'n2']) assert.equal(plain.session.document().require(id).kind, 'g');
  await plain.session.save('plain.svg');

  // 用另一个编辑器读回，避免沿用上个会话中的对象或插件状态。
  const { session, dispatcher } = await createApplication({ files, configPath });
  await session.read('plain.svg');
  const document = session.document();
  for (const id of ['n1', 'n2']) assert.equal(document.require(id).kind, 'box');
  assert.equal(document.require('n2').parent?.id, 'n1');
  assert.equal(document.require('n1-extra').parent?.id, 'n1');
  assert.equal(document.require('n2-rect').geometry().x, '210');
  assert.deepEqual(await dispatcher.execute('stats'), [
    'rect: 3  text: 2  (total 5, containers 3)',
  ]);
  await dispatcher.execute('set n2 fill red');
  await dispatcher.execute('set n2 label "恢复"');
  assert.equal(session.document().require('n2-label').textContent(), '恢复');
  session.undo();
  assert.equal(session.document().require('n2-label').textContent(), '内层');
  assert.equal(session.document().require('n2-rect').attributes().fill, 'red');
  session.undo();
  await session.save('restored.svg');
  assert.equal(files.files.get('restored.svg'), files.files.get('plain.svg'));
});

test('box ID conflicts and a rejected read preserve dirty state, history and save path', async () => {
  const files = new FakeFileStore();
  files.files.set('bad.svg', await readFile('test/fixtures/svg/box-missing-part.svg', 'utf8'));
  const { session, dispatcher } = await createApplication({ files, configPath });
  session.init();
  await dispatcher.execute('create box keep 0 0 80 40 "原文"');
  await dispatcher.execute('create rect a-rect 0 0 1 1');
  await dispatcher.execute('create text b-label 0 0 "占用"');
  await session.save('kept.svg');
  const clean = await dispatcher.execute('tree');
  await dispatcher.execute('set keep fill red');
  await dispatcher.execute('set keep label "新文"');
  session.undo();
  const before = await dispatcher.execute('tree');
  assert.ok(before.includes('├── g#keep (box) *'));

  // 这里同时存在可撤销的 fill 和可重做的 label。失败不应提交事件或重置历史。
  const events: string[] = [];
  const unsubscribe = session.events.subscribe((event) => events.push(event.type));
  for (const [command, error] of [
    ['create box a 0 0 80 40 "A"', 'id already exists: a-rect'],
    ['create box b 0 0 80 40 "B"', 'id already exists: b-label'],
    ['read bad.svg', 'incomplete box: n1 is missing n1-label'],
  ] as const) {
    assert.deepEqual(await dispatcher.execute(command), ['error: ' + error]);
    assert.deepEqual(await dispatcher.execute('tree'), before);
  }
  unsubscribe();
  assert.deepEqual(events, []);
  session.redo();
  assert.equal(session.document().require('keep-label').textContent(), '新文');
  session.undo();
  session.undo();
  assert.deepEqual(await dispatcher.execute('tree'), clean);
  assert.equal(await session.save(), 'saved to kept.svg (5 elements)');
});
