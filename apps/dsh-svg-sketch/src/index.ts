export { apply, inject, name } from './DshSketchPlugin.js';
export type { DshSketchPluginConfig } from './DshSketchPlugin.js';
export type {
  DshFsInfo,
  DshFsService,
  DshFsTarget,
  DshJsonSchema,
  DshParameterSpec,
  DshPluginContext,
  DshTextContent,
  DshToolDefinition,
  DshToolRegistry,
} from './DshContracts.js';
export { CtxFsSvgFileGateway } from './CtxFsSvgFileGateway.js';
export type { SvgFileGateway, SvgFileInfo, SvgFileTarget } from './SvgFileGateway.js';
export { SvgSceneRenderer } from './SvgSceneRenderer.js';
export type { RenderResult } from './SvgSceneRenderer.js';
export type {
  CircleElement,
  EllipseElement,
  LineElement,
  PathElement,
  PolygonElement,
  PolylineElement,
  RectElement,
  SketchElement,
  SketchElementType,
  SketchScene,
  SketchStyle,
  SketchTextAnchor,
  TextElement,
} from './SketchScene.js';
export { createToolDefinitions } from './ToolDefinitions.js';

/** Alias for a complete sketch scene document. */
export type { SketchScene as SketchDocument } from './SketchScene.js';
