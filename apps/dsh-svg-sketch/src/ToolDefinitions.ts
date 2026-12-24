import type {
  DshJsonSchema,
  DshParameterSpec,
  DshTextContent,
  DshToolDefinition,
} from './DshContracts.js';
import type { SketchElement, SketchElementType, SketchScene } from './SketchScene.js';
import type { SvgFileGateway } from './SvgFileGateway.js';
import { SvgSceneRenderer } from './SvgSceneRenderer.js';

const ELEMENT_SPEC: DshParameterSpec = {
  type: 'object',
  additionalProperties: true,
  description:
    'One drawable element. Set type, then supply the geometry required by that type. ' +
    'All geometry uses scene coordinates in user units. Common style fields are optional. ' +
    'Fields that do not belong to the chosen element type are rejected.',
  properties: {
    type: {
      type: 'string',
      required: true,
      description:
        'Required element kind: "rect", "circle", "ellipse", "line", "polyline", ' +
        '"polygon", "path", or "text".',
    },
    id: {
      type: 'string',
      description: 'Optional unique, non-empty SVG element id.',
    },
    fill: {
      type: 'string',
      description: 'Optional SVG fill paint, such as "#e63946", "navy", "none", or "transparent".',
    },
    stroke: {
      type: 'string',
      description: 'Optional SVG stroke paint, such as "#264653", "black", or "none".',
    },
    strokeWidth: {
      type: 'number',
      description: 'Optional positive stroke width in scene user units.',
    },
    opacity: {
      type: 'number',
      description: 'Optional opacity from 0 (transparent) to 1 (opaque), inclusive.',
    },
    x: {
      type: 'number',
      description:
        'Horizontal scene coordinate: the rect left edge or the text anchor. ' +
        'Measured from the canvas left edge.',
    },
    y: {
      type: 'number',
      description:
        'Vertical scene coordinate: the rect top edge or the text baseline anchor. ' +
        'Measured from the canvas top edge.',
    },
    width: {
      type: 'number',
      description: 'rect: positive width in scene user units.',
    },
    height: {
      type: 'number',
      description: 'rect: positive height in scene user units.',
    },
    rx: {
      type: 'number',
      description:
        'rect: optional non-negative horizontal corner radius; ' +
        'ellipse: positive horizontal radius.',
    },
    ry: {
      type: 'number',
      description:
        'rect: optional non-negative vertical corner radius; ' +
        'ellipse: positive vertical radius.',
    },
    cx: {
      type: 'number',
      description: 'circle or ellipse: horizontal center in scene coordinates.',
    },
    cy: {
      type: 'number',
      description: 'circle or ellipse: vertical center in scene coordinates.',
    },
    r: {
      type: 'number',
      description: 'circle: positive radius in scene user units.',
    },
    x1: {
      type: 'number',
      description: 'line: horizontal coordinate of the start point.',
    },
    y1: {
      type: 'number',
      description: 'line: vertical coordinate of the start point.',
    },
    x2: {
      type: 'number',
      description: 'line: horizontal coordinate of the end point.',
    },
    y2: {
      type: 'number',
      description: 'line: vertical coordinate of the end point.',
    },
    points: {
      type: 'string',
      description:
        'polyline or polygon: SVG coordinate-pair string, for example ' +
        '"10,20 30,40 50,20". Coordinates are scene x,y values.',
    },
    d: {
      type: 'string',
      description:
        'path: non-empty SVG path data, for example "M 10 10 L 90 90 Z". ' +
        'Coordinates are scene x,y values.',
    },
    text: {
      type: 'string',
      description: 'text: non-empty text to draw at the anchor point (x,y).',
    },
    fontSize: {
      type: 'number',
      description: 'text: optional positive font size in scene user units.',
    },
    fontFamily: {
      type: 'string',
      description: 'text: optional non-empty CSS font family list, such as "Georgia, serif".',
    },
    fontWeight: {
      type: 'string',
      description:
        'text: optional font weight as a string: "normal", "bold", "bolder", "lighter", ' +
        'or a numeric string from "1" to "1000", such as "700".',
    },
    textAnchor: {
      type: 'string',
      description: 'text: optional horizontal anchor at x: "start", "middle", or "end".',
    },
  },
};

const SKETCH_PARAMETERS: Record<string, DshParameterSpec> = {
  path: {
    type: 'string',
    required: true,
    description: 'Destination SVG file path, resolved by the host filesystem service.',
  },
  width: {
    type: 'number',
    required: true,
    description: 'Canvas width in scene user units; must be positive and finite.',
  },
  height: {
    type: 'number',
    required: true,
    description: 'Canvas height in scene user units; must be positive and finite.',
  },
  background: {
    type: 'string',
    description:
      'Optional full-canvas background paint, such as "#ffffff", "ivory", or "none". ' +
      'It is drawn behind every element.',
  },
  elements: {
    type: 'array',
    required: true,
    description:
      'Drawable scene elements in paint order; later elements appear on top. ' +
      'The array may be empty for a blank or background-only canvas.',
    items: ELEMENT_SPEC,
  },
};

const SKETCH_OUTPUT: DshJsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['path', 'width', 'height', 'elements'],
  properties: {
    path: { type: 'string', description: 'Destination path supplied to the tool.' },
    width: { type: 'number', description: 'Rendered canvas width in scene user units.' },
    height: { type: 'number', description: 'Rendered canvas height in scene user units.' },
    elements: {
      type: 'integer',
      description: 'Number of rendered scene elements; the background is not counted.',
    },
  },
};

const SKETCH_DESCRIPTION =
  'Create an SVG drawing file from a natural-language SVG drawing request whose intent ' +
  'the DSH agent has already interpreted as this structured scene. Use scene coordinates ' +
  'in SVG user units: (0,0) is the top-left corner of the canvas, x increases to the right, ' +
  'y increases downward, and width/height set the canvas size. Colors are SVG paint strings ' +
  'such as "#e63946", "navy", "none", or "transparent", set through the optional full-canvas ' +
  "background and each element's fill/stroke. Supported elements (set type and that " +
  "shape's geometry): rect with x,y (top-left), width,height and optional rx,ry; circle with " +
  'cx,cy,r; ellipse with cx,cy,rx,ry; line with x1,y1,x2,y2; polyline or polygon with points ' +
  'as an SVG coordinate-pair string like "10,20 30,40"; path with non-empty SVG path data d; ' +
  'and text with x,y,text plus optional fontSize,fontFamily,fontWeight (for example "bold" ' +
  'or "700"),textAnchor (start, middle, or end). Every element also accepts the optional ' +
  'style fields id,fill,stroke,strokeWidth,opacity. Elements paint in array order, so later ' +
  'ones appear on top. Supply a destination path, positive canvas width and height, and the ' +
  'elements array.';

const ELEMENT_TYPES: readonly SketchElementType[] = [
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
];
const ELEMENT_TYPE_LIST = ELEMENT_TYPES.map((name) => `"${name}"`).join(', ');
const ARGUMENT_FIELDS: ReadonlySet<string> = new Set([
  'path',
  'width',
  'height',
  'background',
  'elements',
]);
const COMMON_FIELDS: readonly string[] = ['type', 'id', 'fill', 'stroke', 'strokeWidth', 'opacity'];
const GEOMETRY_FIELDS: Readonly<Record<SketchElementType, readonly string[]>> = {
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  polygon: ['points'],
  path: ['d'],
  text: ['x', 'y', 'text', 'fontSize', 'fontFamily', 'fontWeight', 'textAnchor'],
};
const TEXT_ANCHORS: ReadonlySet<string> = new Set(['start', 'middle', 'end']);
const FONT_WEIGHT_KEYWORDS: ReadonlySet<string> = new Set(['normal', 'bold', 'bolder', 'lighter']);
const SVG_NUMBER_SOURCE = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const POINTS_PATTERN = new RegExp(
  `^${SVG_NUMBER_SOURCE}(?:(?:\\s*,\\s*|\\s+)${SVG_NUMBER_SOURCE})*$`,
);

interface SketchSummary {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly elements: number;
}

interface ValidatedSketch {
  readonly path: string;
  readonly scene: SketchScene;
}

type GeometryValidator = (element: Record<string, unknown>, label: string) => void;

const invalidInput = (message: string): never => {
  throw new Error(`Invalid svg_sketch_create arguments: ${message}`);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isElementType = (value: unknown): value is SketchElementType =>
  typeof value === 'string' && (ELEMENT_TYPES as readonly string[]).includes(value);

const requireFiniteNumber = (value: unknown, label: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return invalidInput(`${label} must be a finite number`);
  }
  return value;
};

const requirePositiveNumber = (value: unknown, label: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return invalidInput(`${label} must be a finite number greater than 0`);
  }
  return value;
};

const requireNonNegativeNumber = (value: unknown, label: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return invalidInput(`${label} must be a finite number greater than or equal to 0`);
  }
  return value;
};

const requireNonEmptyString = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return invalidInput(`${label} must be a non-empty string`);
  }
  return value;
};

const requirePoints = (value: unknown, label: string): void => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return invalidInput(`${label} must be a non-empty string of numeric coordinate pairs`);
  }
  const input = value.trim();
  if (!POINTS_PATTERN.test(input)) {
    return invalidInput(`${label} must contain finite numbers separated by whitespace or a comma`);
  }
  const tokens = input.split(/\s*,\s*|\s+/);
  for (const token of tokens) {
    if (!Number.isFinite(Number(token))) {
      return invalidInput(`${label} contains a non-finite coordinate ${JSON.stringify(token)}`);
    }
  }
  if (tokens.length % 2 !== 0) {
    return invalidInput(
      `${label} must contain an even number of coordinates (found ${tokens.length})`,
    );
  }
};

const requireFontWeight = (value: unknown, label: string): void => {
  if (typeof value === 'number') {
    if (Number.isFinite(value) && value >= 1 && value <= 1000) return;
    return invalidInput(
      `${label} must be a number from 1 to 1000, a numeric string in that range, or one of ` +
        '"normal", "bold", "bolder", or "lighter"',
    );
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (FONT_WEIGHT_KEYWORDS.has(normalized)) return;
    if (/^\d+(?:\.\d+)?$/.test(normalized)) {
      const numeric = Number(normalized);
      if (Number.isFinite(numeric) && numeric >= 1 && numeric <= 1000) return;
    }
  }
  return invalidInput(
    `${label} must be a number from 1 to 1000, a numeric string in that range, or one of ` +
      '"normal", "bold", "bolder", or "lighter"',
  );
};

const requireTextAnchor = (value: unknown, label: string): void => {
  if (typeof value !== 'string' || !TEXT_ANCHORS.has(value)) {
    return invalidInput(`${label} must be one of "start", "middle", or "end"`);
  }
};

const validateRect: GeometryValidator = (element, label) => {
  requireFiniteNumber(element['x'], `${label}: x`);
  requireFiniteNumber(element['y'], `${label}: y`);
  requirePositiveNumber(element['width'], `${label}: width`);
  requirePositiveNumber(element['height'], `${label}: height`);
  if (element['rx'] !== undefined) requireNonNegativeNumber(element['rx'], `${label}: rx`);
  if (element['ry'] !== undefined) requireNonNegativeNumber(element['ry'], `${label}: ry`);
};

const validateCircle: GeometryValidator = (element, label) => {
  requireFiniteNumber(element['cx'], `${label}: cx`);
  requireFiniteNumber(element['cy'], `${label}: cy`);
  requirePositiveNumber(element['r'], `${label}: r`);
};

const validateEllipse: GeometryValidator = (element, label) => {
  requireFiniteNumber(element['cx'], `${label}: cx`);
  requireFiniteNumber(element['cy'], `${label}: cy`);
  requirePositiveNumber(element['rx'], `${label}: rx`);
  requirePositiveNumber(element['ry'], `${label}: ry`);
};

const validateLine: GeometryValidator = (element, label) => {
  requireFiniteNumber(element['x1'], `${label}: x1`);
  requireFiniteNumber(element['y1'], `${label}: y1`);
  requireFiniteNumber(element['x2'], `${label}: x2`);
  requireFiniteNumber(element['y2'], `${label}: y2`);
};

const validatePoints: GeometryValidator = (element, label) => {
  requirePoints(element['points'], `${label}: points`);
};

const validatePath: GeometryValidator = (element, label) => {
  requireNonEmptyString(element['d'], `${label}: d`);
};

const validateText: GeometryValidator = (element, label) => {
  requireFiniteNumber(element['x'], `${label}: x`);
  requireFiniteNumber(element['y'], `${label}: y`);
  requireNonEmptyString(element['text'], `${label}: text`);
  if (element['fontSize'] !== undefined) {
    requirePositiveNumber(element['fontSize'], `${label}: fontSize`);
  }
  if (element['fontFamily'] !== undefined) {
    requireNonEmptyString(element['fontFamily'], `${label}: fontFamily`);
  }
  if (element['fontWeight'] !== undefined) {
    requireFontWeight(element['fontWeight'], `${label}: fontWeight`);
  }
  if (element['textAnchor'] !== undefined) {
    requireTextAnchor(element['textAnchor'], `${label}: textAnchor`);
  }
};

const GEOMETRY_VALIDATORS: Readonly<Record<SketchElementType, GeometryValidator>> = {
  rect: validateRect,
  circle: validateCircle,
  ellipse: validateEllipse,
  line: validateLine,
  polyline: validatePoints,
  polygon: validatePoints,
  path: validatePath,
  text: validateText,
};

/**
 * Check one element against the element contract before it reaches the renderer.
 *
 * The renderer repeats these checks with an XML-safety pass; mirroring the
 * structural checks here keeps tool errors specific to the supplied argument.
 */
const validateElement = (
  value: unknown,
  index: number,
  seenIds: Map<string, number>,
): SketchElement => {
  const location = `elements[${index}]`;
  if (!isRecord(value)) {
    return invalidInput(`${location} must be an object with a string type`);
  }
  const type = value['type'];
  if (!isElementType(type)) {
    return invalidInput(`${location}: type must be one of ${ELEMENT_TYPE_LIST}`);
  }
  const context = `${location} (${type})`;
  const allowedFields = new Set([...COMMON_FIELDS, ...GEOMETRY_FIELDS[type]]);
  for (const field of Object.keys(value)) {
    if (!allowedFields.has(field)) {
      invalidInput(`${context}: unsupported field "${field}" for ${type}`);
    }
  }

  const id = value['id'];
  if (id !== undefined) {
    const checkedId = requireNonEmptyString(id, `${context}: id`);
    const firstIndex = seenIds.get(checkedId);
    if (firstIndex !== undefined) {
      invalidInput(
        `${context}: duplicate id ${JSON.stringify(checkedId)} ` +
          `(already used by elements[${firstIndex}])`,
      );
    }
    seenIds.set(checkedId, index);
  }

  GEOMETRY_VALIDATORS[type](value, context);

  for (const field of ['fill', 'stroke'] as const) {
    const paint = value[field];
    if (paint !== undefined) requireNonEmptyString(paint, `${context}: ${field}`);
  }
  if (value['strokeWidth'] !== undefined) {
    requirePositiveNumber(value['strokeWidth'], `${context}: strokeWidth`);
  }
  const opacity = value['opacity'];
  if (opacity !== undefined) {
    const checkedOpacity = requireFiniteNumber(opacity, `${context}: opacity`);
    if (checkedOpacity < 0 || checkedOpacity > 1) {
      invalidInput(`${context}: opacity must be a finite number between 0 and 1`);
    }
  }

  // Every owned field and its runtime shape was checked above; the renderer
  // validates the same object again before serializing it.
  return value as unknown as SketchElement;
};

const readSketchArguments = (args: Record<string, unknown>): ValidatedSketch => {
  if (!isRecord(args)) invalidInput('arguments must be an object');
  for (const field of Object.keys(args)) {
    if (!ARGUMENT_FIELDS.has(field)) invalidInput(`unsupported argument "${field}"`);
  }

  const path = requireNonEmptyString(args['path'], 'path');
  const width = requirePositiveNumber(args['width'], 'width');
  const height = requirePositiveNumber(args['height'], 'height');
  const rawBackground = args['background'];
  const background =
    rawBackground === undefined ? undefined : requireNonEmptyString(rawBackground, 'background');
  const rawElements = args['elements'];
  if (!Array.isArray(rawElements)) return invalidInput('elements must be an array');

  const seenIds = new Map<string, number>();
  const elements: SketchElement[] = [];
  for (let index = 0; index < rawElements.length; index += 1) {
    elements.push(validateElement(rawElements[index], index, seenIds));
  }

  const scene: SketchScene = {
    width,
    height,
    ...(background === undefined ? {} : { background }),
    elements,
  };
  return { path, scene };
};

const describeSketch = (value: unknown): DshTextContent[] => {
  const summary = value as SketchSummary;
  return [
    {
      type: 'text',
      text:
        `created ${summary.path}: canvas ${summary.width}x${summary.height}, ` +
        `${summary.elements} elements`,
    },
  ];
};

/**
 * Build the single model-facing sketch tool.
 *
 * Each call validates a fresh scene, renders it with a fresh renderer, and
 * writes only through the injected gateway. The background lives on the scene.
 */
export function createToolDefinitions(gateway: SvgFileGateway): readonly DshToolDefinition[] {
  const sketch: DshToolDefinition = {
    name: 'svg_sketch_create',
    description: SKETCH_DESCRIPTION,
    parameters: SKETCH_PARAMETERS,
    output: { schema: SKETCH_OUTPUT, render: (_args, value) => describeSketch(value) },
    async execute(args, exec) {
      const signal = exec?.signal;
      const { path, scene } = readSketchArguments(args);
      signal?.throwIfAborted();
      const rendered = new SvgSceneRenderer().render(scene);
      signal?.throwIfAborted();
      const target = await gateway.resolve(path, { signal });
      signal?.throwIfAborted();
      await gateway.writeText(target, rendered.svg, signal);
      return {
        path,
        width: scene.width,
        height: scene.height,
        elements: rendered.elements,
      } satisfies SketchSummary;
    },
  };

  return Object.freeze([sketch]);
}
