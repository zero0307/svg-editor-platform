import * as vscode from 'vscode';
import { SvgToolCommands } from './SvgToolCommands.js';

let disposables: vscode.Disposable[] = [];

/** Extension Host entry point: register the SVG drawing tool commands. */
export function activate(): void {
  const output = vscode.window.createOutputChannel('SVG Gogogo');
  const diagnostics = vscode.languages.createDiagnosticCollection('SVG Gogogo');
  const commands = new SvgToolCommands(output, diagnostics);
  disposables = [output, diagnostics, ...commands.register()];
}

/** Release exactly the commands, diagnostics and channel registered by this activation. */
export function deactivate(): void {
  for (const disposable of disposables.splice(0)) disposable.dispose();
}
