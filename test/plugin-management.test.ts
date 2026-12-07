import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PluginConfigManager } from '@svgframe/cli';

const base = resolve('artifacts/plugin-management-tests');

const workDirectory = async (): Promise<string> => {
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, 'run-'));
};

test('install, disable, enable and uninstall rewrite the config atomically', async () => {
  const work = await workDirectory();
  try {
    const config = join(work, 'plugins.config.json');
    const manager = new PluginConfigManager(config);
    assert.deepEqual(await manager.list(), ['(no plugins)']);
    assert.equal(
      await manager.install('@svgframe/command-stats'),
      'installed @svgframe/command-stats',
    );
    await assert.rejects(manager.install('@svgframe/command-stats'), /already configured/);
    assert.deepEqual(await manager.list(), ['@svgframe/command-stats']);
    assert.equal(
      await manager.disable('@svgframe/command-stats'),
      'disabled @svgframe/command-stats',
    );
    assert.deepEqual(await manager.list(), ['@svgframe/command-stats (disabled)']);
    const disabled = JSON.parse(await readFile(config, 'utf8'));
    assert.equal(disabled.plugins[0].enabled, false);
    assert.equal(
      await manager.enable('@svgframe/command-stats'),
      'enabled @svgframe/command-stats',
    );
    assert.equal('enabled' in JSON.parse(await readFile(config, 'utf8')).plugins[0], false);
    assert.equal(
      await manager.uninstall('@svgframe/command-stats'),
      'uninstalled @svgframe/command-stats',
    );
    assert.deepEqual(await manager.list(), ['(no plugins)']);
    await assert.rejects(manager.uninstall('@svgframe/command-stats'), /not configured/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('invalid configuration and unknown modules are rejected without writing', async () => {
  const work = await workDirectory();
  try {
    const config = join(work, 'plugins.config.json');
    await writeFile(config, '{oops', 'utf8');
    const manager = new PluginConfigManager(config);
    await assert.rejects(manager.list(), /invalid plugin config/);
    await assert.rejects(manager.install('@svgframe/command-stats'), /invalid plugin config/);
    assert.equal(await readFile(config, 'utf8'), '{oops');

    await writeFile(config, '{"plugins":[]}\n', 'utf8');
    await assert.rejects(manager.install('@svgframe/missing-plugin'), /plugin not found/);
    assert.equal(await readFile(config, 'utf8'), '{"plugins":[]}\n');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test('plugin subcommands drive the CLI and change what the next start loads', async () => {
  const work = await workDirectory();
  try {
    const config = join(work, 'plugins.config.json');
    const entry = resolve('apps/cli/dist/main.js');
    interface RunResult {
      readonly status: number | null;
      readonly stdout: string;
      readonly stderr: string;
    }
    const run = (args: readonly string[], input?: string): RunResult =>
      spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8', input }) as RunResult;

    const help = run(['--help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /Plugin management:/);

    const install = run(['plugin', 'install', '@svgframe/command-stats', '--config', config]);
    assert.equal(install.status, 0, install.stderr);
    assert.match(install.stdout, /installed @svgframe\/command-stats/);

    const disabled = run(['plugin', 'disable', '@svgframe/command-stats', '--config', config]);
    assert.equal(disabled.status, 0, disabled.stderr);
    const blocked = run(['--config', config], 'init 10 10\nstats\n');
    assert.equal(blocked.status, 1);
    assert.match(blocked.stdout, /error: unknown command: stats/);

    const enabled = run(['plugin', 'enable', '@svgframe/command-stats', '--config', config]);
    assert.equal(enabled.status, 0, enabled.stderr);
    const allowed = run(['--config', config], 'init 10 10\nstats\n');
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.match(allowed.stdout, /\(total 0, containers 0\)/);

    const list = run(['plugin', 'list', '--config', config]);
    assert.equal(list.status, 0);
    assert.match(list.stdout, /@svgframe\/command-stats/);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
