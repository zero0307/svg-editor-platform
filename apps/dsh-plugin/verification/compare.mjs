// Without --live no model is called. --archive alone also tests both isolated profiles.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cases, responseBytes } from './compareCases.mjs';

const {
  values: { live, archive, patch, output },
} = parseArgs({
  options: {
    live: { type: 'boolean' },
    archive: { type: 'string' },
    patch: { type: 'string' },
    output: { type: 'string' },
  },
});
if (live && !(archive && patch && output))
  throw new Error('Live runs require --archive, --patch and a fresh --output directory.');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = readJson(new URL('../package.json', import.meta.url));
const digest = (raw) => createHash('sha256').update(raw).digest('hex');
const groups = ['control', 'plugin'];
const repetitions = 5;
const schedule = Array.from({ length: repetitions }, (_, i) =>
  cases.flatMap((task, j) =>
    ((i + j) % 2 ? [...groups].reverse() : groups).map((group) => ({ task, group, round: i + 1 })),
  ),
).flat();
function metrics(events) {
  const calls = events.filter((e) => e.type === 'tool_call').map((e) => e.tool);
  const steps = events.filter((e) => e.phase === 'step_end');
  const usage =
    steps.length && steps.every((e) => Number.isFinite(e.usage?.totalTokens))
      ? steps.reduce((sum, e) => sum + e.usage.totalTokens, 0)
      : null;
  return {
    calls: calls.length,
    svgCalls: calls.filter((name) => name?.startsWith('svg_')).length,
    tokens: usage,
    finish: events.findLast((e) => e.type === 'final')?.reason?.kind ?? null,
  };
}
function median(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const half = Math.floor(values.length / 2);
  return (values[half] + values[values.length - 1 - half]) / 2;
}
function summary(rows) {
  return groups.map((group) => {
    const subset = rows.filter((r) => r.group === group);
    const tokens = subset.map((r) => r.tokens).filter(Number.isFinite);
    return {
      group,
      attempts: subset.length,
      successes: subset.filter((r) => r.success).length,
      originalPreserved: subset.filter((r) => r.original).length,
      otherElementsPreserved: subset.filter((r) => r.preserved).length,
      usedSvg: subset.filter((r) => r.svgCalls).length,
      medianSeconds: median(subset.map((r) => r.seconds)),
      medianCalls: median(subset.map((r) => r.calls)),
      tokenSamples: tokens.length,
      medianTokens: median(tokens),
    };
  });
}
async function selfTest() {
  assert.equal(new Set(cases.map((t) => t.key)).size, 10);
  assert.equal(schedule.length, 100);
  const crossed = readFileSync(
    new URL('../../../doc/evidence/dsh/market-0.14.2/wire-natural.svg', import.meta.url),
    'utf8',
  );
  assert.equal((await cases.find((t) => t.key === 'wire').grade(crossed)).changed, false);
  for (const task of cases) {
    const candidate = await task.positive();
    assert.deepEqual(await task.grade(candidate), { changed: true, preserved: true }, task.key);
    assert.equal((await task.grade(task.source)).changed, false, task.key);
    assert.equal(
      (
        await task.grade(
          candidate.replace(
            '</svg>',
            '<rect id="extra" x="0" y="0" width="5" height="5" fill="#FFAAAA"/></svg>',
          ),
        )
      ).preserved,
      false,
      task.key,
    );
  }
  assert.equal(metrics([{ phase: 'step_end' }]).tokens, null);
  assert.equal(
    metrics([
      { phase: 'step_end', usage: { totalTokens: 7 } },
      { phase: 'step_end', usage: { totalTokens: 6 } },
    ]).tokens,
    13,
  );
  assert.equal(median([1, 6, 3, 7]), 4.5);
  return {
    version: manifest.version,
    validatedGraders: cases.map((t) => t.key),
    plannedSessions: schedule.length,
    responseBytes: await responseBytes(),
  };
}

function readTrial(dir, file) {
  try {
    const path = join(dir, file),
      info = lstatSync(path);
    if (info.isFile() && info.size <= 5_000_000) return readFileSync(path, 'utf8');
  } catch {
    /* Missing output is a failed trial. */
  }
}
async function benchmark(run) {
  mkdirSync(output, { mode: 0o700 });
  const rows = [];
  for (const { task, group, round } of schedule) {
    const cwd = mkdtempSync(join(tmpdir(), 'svg-trial-'));
    try {
      writeFileSync(join(cwd, 'input.svg'), task.source);
      const start = performance.now();
      const proc = run(
        [
          '--profile',
          group,
          '--patch',
          resolve(patch),
          '--json',
          '--permission-mode',
          'workspace-write',
          '--approval-policy',
          'never',
          task.prompt,
        ],
        cwd,
      );
      const seconds = Math.round((performance.now() - start) / 10) / 100;
      const events = [];
      for (const line of (proc.stdout ?? '').split('\n')) {
        try {
          const item = JSON.parse(line);
          if (item?.type) events.push(item);
        } catch {
          /* Ignore non-event diagnostics. */
        }
      }
      const stats = metrics(events);
      const original = readTrial(cwd, 'input.svg') === task.source;
      const raw = readTrial(cwd, 'result.svg');
      let grade = { changed: false, preserved: false };
      if (raw)
        try {
          grade = await task.grade(raw);
        } catch {
          /* Invalid SVG or missing target. */
        }
      const success =
        proc.status === 0 &&
        stats.finish === 'completed' &&
        original &&
        grade.changed &&
        grade.preserved;
      const row = {
        key: task.key,
        round,
        group,
        seconds,
        ...stats,
        ...grade,
        original,
        success,
        timeout: proc.error?.code === 'ETIMEDOUT',
        sourceSha256: digest(task.source),
        outputSha256: raw ? digest(raw) : null,
      };
      rows.push(row);
      appendFileSync(join(output, 'trials.jsonl'), JSON.stringify(row) + '\n');
      console.log(JSON.stringify(row));
      if (!row.timeout && (proc.error || (stats.finish !== 'completed' && !stats.calls)))
        throw new Error(
          'Session failed before any tool call. Check DSH configuration before retrying.',
        );
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
  return summary(rows);
}
async function compare(report) {
  const temp = mkdtempSync(join(tmpdir(), 'svg-comparison-'));
  const env = {
    ...process.env,
    DSH_HOME: join(temp, 'home'),
    npm_config_store_dir: join(temp, 'store'),
    XDG_CONFIG_HOME: join(temp, 'config'),
    XDG_DATA_HOME: join(temp, 'data'),
    XDG_STATE_HOME: join(temp, 'state'),
    XDG_CACHE_HOME: join(temp, 'cache'),
  };
  delete env.DEEPSEEK_API_KEY;
  function run(args, cwd) {
    const cli = process.env.DSH_CLI;
    const proc = spawnSync(cli ? process.execPath : 'dsh', cli ? [resolve(cli), ...args] : args, {
      cwd: cwd ?? temp,
      env,
      timeout: cwd ? 200000 : 90000,
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    });
    if (cwd) return proc;
    if (proc.status !== 0)
      throw new Error('Isolated DSH setup failed at ' + args[0] + '. Check dsh, pnpm and archive.');
    return proc.stdout;
  }
  try {
    report.dsh = run(['--version']).trim();
    assert.equal(report.dsh, manifest.engines.dsh);
    report.archiveSha256 = digest(readFileSync(archive));
    for (const group of groups)
      run(['--profile', group, '--from-default-profile', 'headless', '--dump-config']);
    run(['plugin', '--profile', 'plugin', 'add', resolve(archive)]);
    const profile = (group) => join(env.DSH_HOME, 'profiles', group);
    const bundles = (group) => readJson(join(profile(group), 'package.json')).dsh.profile.bundles;
    assert.ok(!bundles('control').includes(manifest.name));
    assert.deepEqual(bundles('plugin'), [...bundles('control'), manifest.name]);
    assert.equal(
      readJson(join(profile('plugin'), 'node_modules', manifest.name, 'package.json')).version,
      manifest.version,
    );
    for (const group of groups) run(['--profile', group, '--help']);
    report.profilesVerified = true;
    if (live) report.results = await benchmark(run);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
const report = await selfTest();
if (archive) await compare(report);
if (live) writeFileSync(join(output, 'summary.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
