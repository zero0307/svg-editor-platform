import { CommandArguments } from './CommandArguments.js';
import type { Command, CommandPreparation } from '@svgframe/core';

/**
 * Ends the interactive session. The REPL recognises the `terminatesSession`
 * metadata before dispatching, so `exit` prints nothing and returns success;
 * every other consumer sees an ordinary read-only command that produces no
 * output.
 */
export class ExitCommand implements Command {
  readonly name = 'exit';
  readonly usage = 'exit';
  readonly terminatesSession = true;
  prepare(args: readonly string[]): CommandPreparation {
    new CommandArguments(args, this.usage).requireCount(0);
    return {
      requiresDocument: false,
      effect: 'query',
      operation: { execute: () => [] },
    };
  }
}
