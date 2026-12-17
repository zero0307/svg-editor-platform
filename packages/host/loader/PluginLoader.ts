import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PluginManifest } from '@svgframe/core';
import { parsePluginConfig, type PluginConfigEntry } from './PluginConfig.js';
import { PluginLoadError } from './PluginLoadError.js';
import { normalizePluginManifest } from './PluginManifest.js';
import type { PluginInstallResult } from './PluginInstallResult.js';
import type { PluginInstaller } from './PluginInstaller.js';

/**
 * B-mode plugin loader.
 *
 * The loader only reads/validates `plugins.config.json`, resolves each module
 * relative to the config file, reads the plugin package manifest and then hands
 * the module object to the same `PluginInstaller` used by A. It never imports a
 * concrete plugin and has no name mapping table.
 *
 * Module resolution failure is reported as `plugin not found`; once a module is
 * found, evaluation or internal dependency failures are reported as activation
 * failures so they are not misclassified as missing plugins. `enabled: false`
 * entries are skipped before resolution or import.
 */
export class PluginLoader {
  constructor(private readonly installer: PluginInstaller) {}

  async loadFromConfig(configPath: string): Promise<readonly PluginInstallResult[]> {
    let entries: readonly PluginConfigEntry[];
    try {
      entries = parsePluginConfig(await readFile(configPath, 'utf8')).plugins;
    } catch {
      return [this.failure('invalid-config', 'invalid plugin config')];
    }
    const baseDirectory = path.dirname(path.resolve(configPath));
    const results: PluginInstallResult[] = [];
    for (const entry of entries) {
      if (entry.enabled === false) continue;
      results.push(await this.installEntry(baseDirectory, entry));
    }
    return results;
  }

  private async installEntry(
    baseDirectory: string,
    entry: PluginConfigEntry,
  ): Promise<PluginInstallResult> {
    let moduleFile: string;
    try {
      moduleFile = await this.resolveModule(baseDirectory, entry.module);
    } catch {
      return this.failure('module-not-found', `plugin not found: ${entry.module}`);
    }

    let manifest: PluginManifest;
    let rawManifest: unknown;
    try {
      rawManifest = await this.readPackageManifest(moduleFile);
      manifest = normalizePluginManifest(rawManifest);
    } catch (error) {
      return this.failure(
        'activation-failed',
        `plugin failed to activate: ${manifestLabel(rawManifest) ?? entry.module} (${reason(error)})`,
      );
    }

    let namespace: Record<string, unknown>;
    try {
      namespace = (await import(pathToFileURL(moduleFile).href)) as Record<string, unknown>;
    } catch (error) {
      return this.failure(
        'activation-failed',
        `plugin failed to activate: ${manifest.name} (${reason(error)})`,
      );
    }
    if (!('default' in namespace) || namespace.default === undefined)
      return this.failure(
        'missing-default-export',
        `plugin has no default export: ${entry.module}`,
      );
    return this.installer.install({
      module: namespace.default,
      manifest,
      options: entry.options,
    });
  }

  private async resolveModule(baseDirectory: string, request: string): Promise<string> {
    if (request.startsWith('.') || path.isAbsolute(request)) {
      const candidate = path.resolve(baseDirectory, request);
      const info = await stat(candidate).catch(() => undefined);
      if (!info) throw new Error('not found');
      if (info.isFile()) return candidate;
      if (!info.isDirectory()) throw new Error('not found');
      const directoryManifest = await this.readJson(path.join(candidate, 'package.json')).catch(
        () => undefined,
      );
      const entry = PluginLoader.entryOf(directoryManifest);
      if (!entry) throw new Error('not found');
      const resolved = path.resolve(candidate, entry);
      const resolvedInfo = await stat(resolved).catch(() => undefined);
      if (!resolvedInfo?.isFile()) throw new Error('not found');
      return resolved;
    }
    const esmTarget = await this.resolveBarePackage(baseDirectory, request);
    if (esmTarget) return esmTarget;
    try {
      return createRequire(path.join(baseDirectory, 'plugin-loader.cjs')).resolve(request);
    } catch {
      throw new Error('not found');
    }
  }

  /**
   * Resolve a bare ESM package name from the config directory.
   *
   * Node's CommonJS resolver only honors `require` conditions, so an ESM-only
   * package (`exports: { ".": { "import": "./index.js" } }`) would be reported as
   * missing. Read the nearest `node_modules/<name>/package.json`, select the
   * `exports` target using the ESM conditions (`node`, `import`, `default`), and
   * return the resolved file. Packages without an import-usable `exports` target
   * fall back to `createRequire` for `main`/`require` compatibility.
   */
  private async resolveBarePackage(
    baseDirectory: string,
    request: string,
  ): Promise<string | undefined> {
    const specifier = PluginLoader.splitPackageSpecifier(request);
    if (!specifier) return undefined;
    const packageDirectory = await PluginLoader.findPackageDirectory(baseDirectory, specifier.name);
    if (!packageDirectory) return undefined;
    let manifest: unknown;
    try {
      manifest = await this.readJson(path.join(packageDirectory, 'package.json'));
    } catch {
      return undefined;
    }
    const target = PluginLoader.exportsTarget(manifest, specifier.subpath);
    if (!target) return undefined;
    const resolved = path.resolve(packageDirectory, target);
    const info = await stat(resolved).catch(() => undefined);
    return info?.isFile() ? resolved : undefined;
  }

  private static splitPackageSpecifier(
    request: string,
  ): { readonly name: string; readonly subpath: string } | undefined {
    if (request.startsWith('node:')) return undefined;
    const parts = request.split('/');
    if (request.startsWith('@')) {
      if (parts.length < 2 || !parts[0] || !parts[1]) return undefined;
      return { name: `${parts[0]}/${parts[1]}`, subpath: parts.slice(2).join('/') };
    }
    return parts[0] ? { name: parts[0], subpath: parts.slice(1).join('/') } : undefined;
  }

  private static async findPackageDirectory(
    baseDirectory: string,
    name: string,
  ): Promise<string | undefined> {
    let directory = path.resolve(baseDirectory);
    for (;;) {
      const candidate = path.join(directory, 'node_modules', ...name.split('/'));
      const info = await stat(candidate).catch(() => undefined);
      if (info?.isDirectory()) return candidate;
      const parent = path.dirname(directory);
      if (parent === directory) return undefined;
      directory = parent;
    }
  }

  private static exportsTarget(manifest: unknown, subpath: string): string | undefined {
    if (typeof manifest !== 'object' || manifest === null) return undefined;
    const exportsField = (manifest as Record<string, unknown>).exports;
    if (exportsField === undefined) return undefined;
    return PluginLoader.resolveExports(exportsField, subpath);
  }

  private static resolveExports(value: unknown, subpath: string): string | undefined {
    if (typeof value === 'string') return subpath === '' ? value : undefined;
    if (Array.isArray(value)) {
      for (const entry of value) {
        const resolved = PluginLoader.resolveExports(entry, subpath);
        if (resolved) return resolved;
      }
      return undefined;
    }
    if (typeof value !== 'object' || value === null) return undefined;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    const hasSubpathKeys = keys.some((key) => key.startsWith('.'));
    if (!hasSubpathKeys) {
      if (subpath !== '') return undefined;
      return PluginLoader.resolveConditions(record);
    }
    const wanted = subpath === '' ? '.' : `./${subpath}`;
    if (wanted in record) return PluginLoader.resolveExports(record[wanted], '');
    for (const key of keys) {
      if (!key.includes('*')) continue;
      const [prefix, suffix] = key.split('*');
      if (!prefix || suffix === undefined) continue;
      if (!wanted.startsWith(prefix) || !wanted.endsWith(suffix)) continue;
      const matched = wanted.slice(prefix.length, wanted.length - suffix.length);
      const resolved = PluginLoader.resolveExports(record[key], '');
      if (resolved) return resolved.replaceAll('*', matched);
    }
    return undefined;
  }

  private static resolveConditions(record: Record<string, unknown>): string | undefined {
    const conditions = new Set(['node', 'import', 'default']);
    for (const [condition, value] of Object.entries(record)) {
      if (!conditions.has(condition)) continue;
      const resolved = PluginLoader.resolveExports(value, '');
      if (resolved) return resolved;
    }
    return undefined;
  }

  private async readPackageManifest(moduleFile: string): Promise<unknown> {
    let directory = path.dirname(moduleFile);
    for (;;) {
      const candidate = path.join(directory, 'package.json');
      const text = await readFile(candidate, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error?.code === 'ENOENT') return undefined;
        throw error;
      });
      if (text !== undefined) return JSON.parse(text.replace(/^\uFEFF/, ''));
      const parent = path.dirname(directory);
      if (parent === directory) throw new Error('package.json not found');
      directory = parent;
    }
  }

  private async readJson(file: string): Promise<unknown> {
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  }

  private static entryOf(manifest: unknown): string | undefined {
    if (typeof manifest !== 'object' || manifest === null) return undefined;
    const value = manifest as Record<string, unknown>;
    if (typeof value.main === 'string' && value.main) return value.main;
    const exportsField = value.exports;
    if (typeof exportsField === 'string' && exportsField) return exportsField;
    if (typeof exportsField !== 'object' || exportsField === null) return undefined;
    const root = (exportsField as Record<string, unknown>)['.'];
    if (typeof root === 'string' && root) return root;
    if (typeof root !== 'object' || root === null) return undefined;
    for (const key of ['import', 'default']) {
      const target = (root as Record<string, unknown>)[key];
      if (typeof target === 'string' && target) return target;
    }
    return undefined;
  }

  private failure(code: PluginLoadError['code'], message: string): PluginInstallResult {
    return { ok: false, error: new PluginLoadError(code, message) };
  }
}

const reason = (error: unknown): string =>
  String(error instanceof Error ? error.message : error).replace(/[\r\n]+/g, ' ');

const manifestLabel = (value: unknown): string | undefined => {
  const name = (value as { name?: unknown } | null | undefined)?.name;
  return typeof name === 'string' && name ? name : undefined;
};
