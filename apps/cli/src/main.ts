import { createReadStream } from 'node:fs';
import dirPlugin from '@svgframe/command-dir';
import statsPlugin from '@svgframe/command-stats';
import boxPlugin from '@svgframe/shape-box';
import treeModifiedPlugin from '@svgframe/tree-modified';
import { createApplication } from './Application.js';
import { PLUGIN_USAGE, runPluginCommand } from './PluginCommandLine.js';
import { Repl } from './Repl.js';

const USAGE =
  'error: usage: npm run cli -- [--script <file> | --help] | plugin <list|install|enable|disable|uninstall> [module] [--config <file>]';

/**
 * A-mode (explicit code assembly) contributions for this top-level composition
 * root. B-mode reads the same plugins from `plugins.config.json`; both enter the
 * shared `PluginInstaller` path. Order matches the config file, so `help` lists
 * the optional commands and shape types in the same order for both roots and the
 * tree labels keep the box-before-modified suffix order.
 */
const embeddedPlugins = [
  { module: statsPlugin, manifest: statsPlugin.manifest },
  { module: dirPlugin, manifest: dirPlugin.manifest },
  { module: boxPlugin, manifest: boxPlugin.manifest },
  { module: treeModifiedPlugin, manifest: treeModifiedPlugin.manifest },
];

interface ParsedArguments {
  readonly script?: string;
  readonly config?: string;
}

const parseArguments = (args: readonly string[]): ParsedArguments | undefined => {
  let script: string | undefined;
  let config: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!;
    if (argument === '--script') {
      if (index + 1 >= args.length) return undefined;
      script = args[++index]!;
      continue;
    }
    if (argument === '--config') {
      const candidate = args[index + 1];
      if (candidate !== undefined && !candidate.startsWith('--')) {
        config = candidate;
        index++;
      } else {
        config = 'plugins.config.json';
      }
      continue;
    }
    return undefined;
  }
  return { script, config };
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  if (args[0] === 'plugin') {
    process.exitCode = await runPluginCommand(args.slice(1));
    return;
  }
  if (args.length === 1 && args[0] === '--help') {
    const application = await createApplication({ embeddedPlugins });
    console.log((await application.dispatcher.help()).join('\n'));
    console.log(`\n${PLUGIN_USAGE}`);
    return;
  }
  const parsed = parseArguments(args);
  if (!parsed) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const application = await createApplication({
    configPath: parsed.config,
    embeddedPlugins,
    onPluginError: (message) => console.error(`error: ${message}`),
  });
  const input = parsed.script
    ? createReadStream(parsed.script, { encoding: 'utf8' })
    : process.stdin;
  const interactive = parsed.script === undefined && Boolean(process.stdin.isTTY);
  const success = await new Repl(application.dispatcher).run(input, process.stdout, interactive);
  if (!success && !interactive) process.exitCode = 1;
};

try {
  await main();
} catch (error) {
  const args = process.argv.slice(2);
  const scriptIndex = args.indexOf('--script');
  const script = scriptIndex >= 0 ? args[scriptIndex + 1] : undefined;
  console.error(`error: ${script ? `cannot read script: ${script}` : messageOf(error)}`);
  process.exitCode = 1;
}
