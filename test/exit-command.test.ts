import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { Readable, Writable } from 'node:stream';
import { Repl } from '@svgframe/cli';
import { TestHarness } from './TestHarness.js';

const collect = (): { sink: Writable; text: () => string } => {
  let output = '';
  const sink = new Writable({
    write(chunk, _encoding, callback) {
      output += chunk.toString();
      callback();
    },
  });
  return { sink, text: () => output };
};

test('exit ends the session before running later lines', async () => {
  const h = new TestHarness();
  const { sink, text } = collect();
  const success = await new Repl(h.router).run(
    Readable.from(['init 10 10\n', 'exit\n', 'create rect r 0 0 1 1\n']),
    sink,
    false,
  );
  assert.equal(success, true);
  assert.match(text(), /canvas 10x10 created/);
  assert.doesNotMatch(text(), /rect#r created/);
});

test('exit is listed in help, needs no document and produces no output', async () => {
  const h = new TestHarness();
  const help = await h.router.execute('help');
  assert.ok(help.includes('exit'), help.join('\n'));
  assert.deepEqual(await h.router.execute('exit'), []);
});

test('exit with arguments is an error and does not terminate the session', async () => {
  const h = new TestHarness();
  const { sink, text } = collect();
  const success = await new Repl(h.router).run(
    Readable.from(['exit now\n', 'init 5 5\n']),
    sink,
    false,
  );
  assert.equal(success, false);
  assert.match(text(), /error: usage: exit/);
  assert.match(text(), /canvas 5x5 created/);
});

test('interactive prompt closes cleanly on exit', async () => {
  const h = new TestHarness();
  const { sink, text } = collect();
  const success = await new Repl(h.router).run(Readable.from(['exit\n']), sink, true);
  assert.equal(success, true);
  assert.match(text(), /svg>/);
});

test('script mode stops at exit and returns status 0', () => {
  const directory = mkdtempSync(join(tmpdir(), 'svg-exit-'));
  try {
    const script = join(directory, 'commands.txt');
    writeFileSync(script, 'init 3 3\nexit\ncreate rect r 0 0 1 1\n', 'utf8');
    const run = spawnSync(
      process.execPath,
      [resolve('apps/cli/dist/main.js'), '--script', script],
      {
        encoding: 'utf8',
      },
    );
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /canvas 3x3 created/);
    assert.doesNotMatch(run.stdout, /rect#r created/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('exit releases an interactive process so the shell prompt returns', async () => {
  const child = spawn(process.execPath, [resolve('apps/cli/dist/main.js')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stdin.write('init 5 5\nexit\n');
  const status = await new Promise<number | null>((resolvePromise, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`process did not exit after exit; output=${output}`));
    }, 5000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolvePromise(code);
    });
  });
  assert.equal(status, 0);
  assert.match(output, /canvas 5x5 created/);
});
