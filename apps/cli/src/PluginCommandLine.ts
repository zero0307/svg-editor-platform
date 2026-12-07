import { PluginConfigManager } from './PluginConfigManager.js';

export const PLUGIN_USAGE = [
  'Plugin management:',
  '  plugin list [--config <file>]',
  '  plugin install <module> [--config <file>]',
  '  plugin enable <module> [--config <file>]',
  '  plugin disable <module> [--config <file>]',
  '  plugin uninstall <module> [--config <file>]',
].join('\n');

const ACTIONS = new Set(['list', 'install', 'enable', 'disable', 'uninstall']);
const CONTROL_USAGE =
  'error: usage: plugin <list|install|enable|disable|uninstall> [module] [--config <file>]';

/**
 * CLI-level plugin management. It mutates only the B-mode configuration and is
 * deliberately separate from the REPL: plugin assembly happens at startup, so
 * install/disable/uninstall are shell subcommands rather than `svg>` commands.
 */
export async function runPluginCommand(args: readonly string[]): Promise<number> {
  if (args.length === 0) {
    console.error(PLUGIN_USAGE);
    return 1;
  }
  if (args[0] === '--help') {
    console.log(PLUGIN_USAGE);
    return 0;
  }
  let config = 'plugins.config.json';
  const positional: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!;
    if (argument === '--config') {
      const value = args[++index];
      if (!value) {
        console.error(CONTROL_USAGE);
        return 1;
      }
      config = value;
      continue;
    }
    positional.push(argument);
  }
  const [action, module, ...rest] = positional;
  if (!action || !ACTIONS.has(action) || rest.length > 0) {
    console.error(
      action && !ACTIONS.has(action) ? `error: unknown plugin action: ${action}` : CONTROL_USAGE,
    );
    return 1;
  }
  const manager = new PluginConfigManager(config);
  try {
    if (action === 'list') {
      if (module) {
        console.error(CONTROL_USAGE);
        return 1;
      }
      for (const line of await manager.list()) console.log(line);
      return 0;
    }
    if (!module) {
      console.error(CONTROL_USAGE);
      return 1;
    }
    const message =
      action === 'install'
        ? await manager.install(module)
        : action === 'enable'
          ? await manager.enable(module)
          : action === 'disable'
            ? await manager.disable(module)
            : await manager.uninstall(module);
    console.log(message);
    return 0;
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
