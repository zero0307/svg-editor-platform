import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parsePluginConfig, type PluginConfigEntry } from '@svgframe/host';

/** Resolver anchor; never written to disk. */
const RESOLVER = '__plugin-config__.cjs';

/**
 * Reads and writes the B-mode plugin configuration.
 *
 * The manager is the only place that mutates `plugins.config.json`: entries keep
 * their order, writes are atomic (temporary file + rename), and every failure
 * leaves the previous file untouched. Module resolution mirrors the loader, so
 * an installed entry is guaranteed to be resolvable from the config directory.
 */
export class PluginConfigManager {
  private readonly absolutePath: string;
  constructor(configPath: string) {
    this.absolutePath = path.resolve(configPath);
  }
  get path(): string {
    return this.absolutePath;
  }
  async list(): Promise<readonly string[]> {
    const entries = await this.read();
    if (!entries.length) return ['(no plugins)'];
    return entries.map((entry) => `${entry.module}${entry.enabled === false ? ' (disabled)' : ''}`);
  }
  async install(module: string): Promise<string> {
    const name = this.requireName(module);
    const entries = await this.read();
    if (entries.some((entry) => entry.module === name))
      throw new Error(`plugin already configured: ${name}`);
    await this.assertResolvable(name);
    await this.write([...entries, { module: name }]);
    return `installed ${name}`;
  }
  async enable(module: string): Promise<string> {
    const name = this.requireName(module);
    const entries = await this.read();
    const target = entries.find((entry) => entry.module === name);
    if (!target) throw new Error(`plugin not configured: ${name}`);
    const updated = entries.map((entry) =>
      entry.module === name ? { module: entry.module, ...optionsOf(entry) } : entry,
    );
    await this.write(updated);
    return `enabled ${name}`;
  }
  async disable(module: string): Promise<string> {
    const name = this.requireName(module);
    const entries = await this.read();
    const target = entries.find((entry) => entry.module === name);
    if (!target) throw new Error(`plugin not configured: ${name}`);
    const updated = entries.map((entry) =>
      entry.module === name ? { ...entry, enabled: false } : entry,
    );
    await this.write(updated);
    return `disabled ${name}`;
  }
  async uninstall(module: string): Promise<string> {
    const name = this.requireName(module);
    const entries = await this.read();
    if (!entries.some((entry) => entry.module === name))
      throw new Error(`plugin not configured: ${name}`);
    await this.write(entries.filter((entry) => entry.module !== name));
    return `uninstalled ${name}`;
  }
  private requireName(module: string): string {
    const name = module.trim();
    if (!name) throw new Error('module name is required');
    return name;
  }
  private async read(): Promise<PluginConfigEntry[]> {
    let text: string;
    try {
      text = await readFile(this.absolutePath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return [...parsePluginConfig(text).plugins];
  }
  private async write(entries: readonly PluginConfigEntry[]): Promise<void> {
    await mkdir(path.dirname(this.absolutePath), { recursive: true });
    const temporary = `${this.absolutePath}.${process.pid}.tmp`;
    try {
      await writeFile(temporary, `${JSON.stringify({ plugins: entries }, null, 2)}\n`, 'utf8');
      await rename(temporary, this.absolutePath);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }
  private async assertResolvable(request: string): Promise<void> {
    const base = path.dirname(this.absolutePath);
    try {
      const resolver = createRequire(path.join(base, RESOLVER));
      resolver.resolve(
        request.startsWith('.') || path.isAbsolute(request) ? path.resolve(base, request) : request,
      );
    } catch {
      throw new Error(`plugin not found: ${request}`);
    }
  }
}

const optionsOf = (entry: PluginConfigEntry): { options?: Readonly<Record<string, unknown>> } =>
  entry.options === undefined ? {} : { options: entry.options };
