import type { SvgFileGateway, SvgFileInfo, SvgFileTarget } from '../src/SvgFileGateway.js';

/** A write that reached the in-memory filesystem, in call order. */
export interface FakeWrite {
  readonly path: string;
  readonly content: string;
}

/**
 * In-memory `SvgFileGateway` test double.
 *
 * Tests seed `files`, force resolve, read or write failures, then inspect
 * `writes` (or `files`) — no Node file API and no CLI subprocess is involved.
 * Failed writes throw before anything is recorded.
 */
export class FakeSvgFileGateway implements SvgFileGateway {
  /** Current file content keyed by `displayPath`. */
  readonly files = new Map<string, string>();

  /** Successful `writeText` calls in order, including overwritten content. */
  readonly writes: FakeWrite[] = [];

  /** Paths passed to `resolve`, in call order. */
  readonly resolved: string[] = [];

  /**
   * Inject a failure for one operation. `true` throws the default error,
   * an `Error` is thrown as-is, and `false` (the default) succeeds.
   */
  failResolve: boolean | Error = false;
  failStat: boolean | Error = false;
  failRead: boolean | Error = false;
  failWrite: boolean | Error = false;

  private fail(flag: boolean | Error, fallback: string): void {
    if (flag === false) return;
    throw flag === true ? new Error(fallback) : flag;
  }

  async resolve(path: string, options: { signal?: AbortSignal } = {}): Promise<SvgFileTarget> {
    options.signal?.throwIfAborted();
    this.resolved.push(path);
    this.fail(this.failResolve, `cannot resolve path: ${path}`);
    return { displayPath: path };
  }

  async stat(target: SvgFileTarget, signal?: AbortSignal): Promise<SvgFileInfo | undefined> {
    signal?.throwIfAborted();
    this.fail(this.failStat, `cannot stat file: ${target.displayPath}`);
    const content = this.files.get(target.displayPath);
    return content === undefined ? undefined : { size: content.length };
  }

  async readText(target: SvgFileTarget, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    this.fail(this.failRead, `cannot read file: ${target.displayPath}`);
    const content = this.files.get(target.displayPath);
    if (content === undefined) throw new Error(`cannot read file: ${target.displayPath}`);
    return content;
  }

  async writeText(target: SvgFileTarget, content: string, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted();
    this.fail(this.failWrite, `cannot write file: ${target.displayPath}`);
    this.files.set(target.displayPath, content);
    this.writes.push({ path: target.displayPath, content });
  }
}
