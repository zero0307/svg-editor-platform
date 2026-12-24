import path from 'node:path';
import * as vscode from 'vscode';
import {
  FlowchartBuilder,
  SvgInspector,
  SvgRuntime,
  SvgSceneRenderer,
  proofread,
} from '@svgframe/svg-tools';
import type {
  FlowchartEdge,
  FlowchartNode,
  FlowchartRequest,
  ProofreadResult,
  SketchScene,
} from '@svgframe/svg-tools';
import { SvgSketchPrompt } from './SvgSketchPrompt.js';

const DIAGNOSTIC_SOURCE = 'SVG Gogogo Proofreader';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const isSvgPath = (fsPath: string): boolean => /\.svg$/i.test(fsPath);
const svgFilters = { SVG: ['svg'] };
const jsonFilters = { JSON: ['json'] };

interface JsonInput {
  readonly uri: vscode.Uri;
  readonly text: string;
}

/**
 * VSCode command adapter for the three SVG tool plugins.
 *
 * The command bodies are thin host wrappers around the same `@svgframe/svg-tools`
 * classes used by the DSH bundles. File reads/writes and diagnostics use VSCode
 * APIs only; no DSH context or Node filesystem is required for the operation.
 */
export class SvgToolCommands {
  constructor(
    private readonly output: vscode.OutputChannel,
    private readonly diagnostics: vscode.DiagnosticCollection,
  ) {}

  register(): vscode.Disposable[] {
    return [
      vscode.commands.registerCommand('svgGogogo.inspect', () => this.inspectCurrent()),
      vscode.commands.registerCommand('svgGogogo.proofread', () => this.proofreadCurrent()),
      vscode.commands.registerCommand('svgGogogo.createFlowchart', () => this.createFlowchart()),
      vscode.commands.registerCommand('svgGogogo.createSketch', () => this.createSketch()),
      vscode.commands.registerCommand('svgGogogo.createSketchFromScene', () =>
        this.createSketchFromScene(),
      ),
      vscode.workspace.onDidChangeTextDocument((event) =>
        this.diagnostics.delete(event.document.uri),
      ),
      vscode.workspace.onDidCloseTextDocument((document) => this.diagnostics.delete(document.uri)),
    ];
  }

  private async inspectCurrent(): Promise<void> {
    const document = await this.pickSvgDocument();
    if (!document) return;
    try {
      const source = document.getText();
      const runtime = SvgRuntime.create();
      const decoded = runtime.codec.decode(source);
      decoded.document.validate();
      const inspection = SvgInspector.project(document.uri.fsPath, decoded.document);
      const kinds = Object.entries(inspection.kinds)
        .map(([kind, count]) => `${kind}=${count}`)
        .join(', ');
      const children = inspection.rootChildren.length
        ? inspection.rootChildren.join(', ')
        : '(none)';
      const summary =
        `${document.uri.fsPath}: canvas ${inspection.width}x${inspection.height}, ` +
        `${inspection.elements} elements; kinds: ${kinds || '(none)'}; ` +
        `root children: ${children}`;
      this.output.appendLine(summary);
      this.output.show(true);
      void vscode.window.showInformationMessage(summary);
    } catch (error) {
      this.reportError('SVG inspection failed', error);
    }
  }

  private async proofreadCurrent(): Promise<void> {
    const document = await this.pickSvgDocument();
    if (!document) return;
    try {
      const result = proofread(document.getText());
      this.diagnostics.set(document.uri, this.toDiagnostics(document, result));
      const detail = result.findings.length
        ? result.findings.map((finding) => `${finding.rule}: ${finding.ids.join(', ')}`).join('; ')
        : 'no findings';
      const summary = `${document.uri.fsPath}: ${result.nodeCount} nodes, ${detail}`;
      this.output.appendLine(summary);
      this.output.show(true);
      if (result.findings.length === 0) {
        void vscode.window.showInformationMessage(summary);
      } else {
        void vscode.window.showWarningMessage(summary);
      }
    } catch (error) {
      this.diagnostics.delete(document.uri);
      this.reportError('Flowchart proofreading failed', error);
    }
  }

  private async createFlowchart(): Promise<void> {
    const input = await this.pickJsonInput('选择流程图节点与连线 JSON');
    if (!input) return;
    const outputUri = await this.pickOutputUri('flowchart.svg');
    if (!outputUri) return;
    try {
      const parsed = this.parseFlowchartInput(input.text);
      const request: FlowchartRequest = {
        path: outputUri.fsPath,
        nodes: parsed.nodes,
        edges: parsed.edges,
      };
      const { svg, summary } = new FlowchartBuilder(SvgRuntime.create()).build(request);
      await vscode.workspace.fs.writeFile(outputUri, new TextEncoder().encode(svg));
      const message =
        `Created ${summary.path}: ${summary.nodes} nodes, ${summary.connectors} connectors, ` +
        `${summary.elements} elements`;
      this.output.appendLine(message);
      this.output.show(true);
      void vscode.window.showInformationMessage(message);
    } catch (error) {
      this.reportError('Flowchart creation failed', error);
    }
  }

  private async createSketch(): Promise<void> {
    const description = await vscode.window.showInputBox({
      title: 'SVG: Draw from Natural Language',
      prompt: '描述要绘制的 SVG 图像，例如“蓝色圆角卡片组成的三层架构图，使用箭头连接”',
      placeHolder: '请输入自然语言绘图描述',
      ignoreFocusOut: true,
      validateInput: (value) => (value.trim().length === 0 ? '描述不能为空' : undefined),
    });
    if (!description) return;
    const outputUri = await this.pickOutputUri('sketch.svg');
    if (!outputUri) return;

    try {
      const models = await vscode.lm.selectChatModels({});
      const model = models[0];
      if (!model) {
        void vscode.window.showErrorMessage(
          '没有可用的 VSCode 语言模型。请安装并启用支持 Language Model API 的聊天模型扩展，' +
            '或改用命令“SVG Gogogo: Create Sketch from Scene JSON”。',
        );
        return;
      }
      const messages = [vscode.LanguageModelChatMessage.User(SvgSketchPrompt.build(description))];
      const cancellation = new vscode.CancellationTokenSource();
      try {
        const response = await model.sendRequest(messages, {}, cancellation.token);
        let text = '';
        for await (const fragment of response.text) text += fragment;
        const scene = SvgSketchPrompt.parse(text);
        await this.writeSketch(scene, outputUri);
      } finally {
        cancellation.dispose();
      }
    } catch (error) {
      this.reportError('Natural-language SVG drawing failed', error);
    }
  }

  private async createSketchFromScene(): Promise<void> {
    const input = await this.pickJsonInput('选择结构化 SVG 场景 JSON');
    if (!input) return;
    const outputUri = await this.pickOutputUri('sketch.svg');
    if (!outputUri) return;
    try {
      const scene = SvgSketchPrompt.parse(input.text);
      await this.writeSketch(scene, outputUri);
    } catch (error) {
      this.reportError('SVG scene rendering failed', error);
    }
  }

  private async writeSketch(scene: SketchScene, outputUri: vscode.Uri): Promise<void> {
    const rendered = new SvgSceneRenderer().render(scene);
    await vscode.workspace.fs.writeFile(outputUri, new TextEncoder().encode(rendered.svg));
    const message = `Created ${outputUri.fsPath}: canvas ${scene.width}x${scene.height}, ${rendered.elements} elements`;
    this.output.appendLine(message);
    this.output.show(true);
    void vscode.window.showInformationMessage(message);
  }

  private parseFlowchartInput(text: string): {
    readonly nodes: readonly FlowchartNode[];
    readonly edges: readonly FlowchartEdge[];
  } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error(`流程图 JSON 无效：${errorText(error)}`);
    }
    if (!isRecord(parsed) || !Array.isArray(parsed['nodes']) || !Array.isArray(parsed['edges'])) {
      throw new Error('流程图 JSON 必须包含 nodes 和 edges 两个数组。');
    }
    return {
      nodes: parsed['nodes'] as readonly FlowchartNode[],
      edges: parsed['edges'] as readonly FlowchartEdge[],
    };
  }

  private toDiagnostics(
    document: vscode.TextDocument,
    result: ProofreadResult,
  ): vscode.Diagnostic[] {
    return result.findings.map((finding) => {
      const diagnostic = new vscode.Diagnostic(
        this.rangeForId(document, finding.ids[0]),
        finding.message,
        vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = DIAGNOSTIC_SOURCE;
      diagnostic.code = finding.rule;
      return diagnostic;
    });
  }

  private rangeForId(document: vscode.TextDocument, id: string | undefined): vscode.Range {
    if (id) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`id\\s*=\\s*["']${escaped}["']`).exec(document.getText());
      if (match) {
        const start = document.positionAt(match.index);
        const end = document.positionAt(match.index + match[0].length);
        return new vscode.Range(start, end);
      }
    }
    return new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0));
  }

  private async pickSvgDocument(): Promise<vscode.TextDocument | undefined> {
    const active = vscode.window.activeTextEditor?.document;
    if (active && isSvgPath(active.uri.fsPath)) return active;
    const selected = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: svgFilters,
      openLabel: '选择 SVG 文件',
    });
    const uri = selected?.[0];
    if (!uri) return undefined;
    const document = await vscode.workspace.openTextDocument(uri);
    if (!isSvgPath(document.uri.fsPath)) {
      void vscode.window.showWarningMessage('请选择一个 .svg 文件。');
      return undefined;
    }
    return document;
  }

  private async pickJsonInput(openLabel: string): Promise<JsonInput | undefined> {
    const active = vscode.window.activeTextEditor?.document;
    if (
      active &&
      (active.languageId === 'json' || active.uri.fsPath.toLowerCase().endsWith('.json'))
    ) {
      return { uri: active.uri, text: active.getText() };
    }
    const selected = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: jsonFilters,
      openLabel,
    });
    const uri = selected?.[0];
    if (!uri) return undefined;
    const document = await vscode.workspace.openTextDocument(uri);
    return { uri, text: document.getText() };
  }

  private async pickOutputUri(defaultName: string): Promise<vscode.Uri | undefined> {
    const active = vscode.window.activeTextEditor?.document.uri;
    let defaultUri: vscode.Uri | undefined;
    if (active && active.scheme === 'file') {
      defaultUri = vscode.Uri.file(path.join(path.dirname(active.fsPath), defaultName));
    } else {
      const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
      if (folder) defaultUri = vscode.Uri.file(path.join(folder.fsPath, defaultName));
    }
    return vscode.window.showSaveDialog({
      defaultUri,
      filters: svgFilters,
      saveLabel: '保存 SVG',
    });
  }

  private reportError(title: string, error: unknown): void {
    const message = `${title}: ${errorText(error)}`;
    this.output.appendLine(message);
    this.output.show(true);
    void vscode.window.showErrorMessage(message);
  }
}
