import type { SketchElementType, SketchScene } from './SketchScene.js';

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

/** Result of rendering one validated scene. */
export interface RenderResult {
  /** Standalone SVG document text (no XML declaration). */
  readonly svg: string;
  /** Number of rendered scene elements; the optional background rectangle is not counted. */
  readonly elements: number;
}

const SCENE_CONTEXT = 'SketchScene';
const SCENE_FIELDS: ReadonlySet<string> = new Set(['width', 'height', 'background', 'elements']);
const COMMON_FIELDS: ReadonlySet<string> = new Set([
  'type',
  'id',
  'fill',
  'stroke',
  'strokeWidth',
  'opacity',
]);

const TEXT_ANCHORS: ReadonlySet<string> = new Set(['start', 'middle', 'end']);
const FONT_WEIGHT_KEYWORDS: ReadonlySet<string> = new Set(['normal', 'bold', 'bolder', 'lighter']);

const SVG_NUMBER_SOURCE = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const SVG_NUMBER_PATTERN = new RegExp(`^${SVG_NUMBER_SOURCE}$`);
const POINTS_PATTERN = new RegExp(
  `^${SVG_NUMBER_SOURCE}(?:(?:\\s*,\\s*|\\s+)${SVG_NUMBER_SOURCE})*$`,
);

const XML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

type RawElement = Readonly<Record<string, unknown>>;
type Attribute = readonly [name: string, value: string];

interface ElementGeometry {
  /** Attributes in serialization order: geometry first, then type-specific presentation. */
  readonly attributes: readonly Attribute[];
  /** Character data for text elements. Only the text validator sets this. */
  readonly text?: string;
}

interface ElementCodec {
  /** Every field accepted on this element, including the common style fields. */
  readonly allowedFields: ReadonlySet<string>;
  readonly validate: (raw: RawElement, context: string) => ElementGeometry;
}

interface NormalizedElement {
  readonly tag: SketchElementType;
  readonly attributes: readonly Attribute[];
  readonly text?: string;
}

interface NormalizedScene {
  readonly width: number;
  readonly height: number;
  readonly background?: string;
  readonly elements: readonly NormalizedElement[];
}

function invalid(context: string, message: string): never {
  throw new Error(`Invalid sketch scene: ${context}: ${message}`);
}

function formatNumber(value: number): string {
  return Object.is(value, -0) ? '0' : String(value);
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ENTITIES[character] ?? character);
}

/** Reject characters that XML 1.0 cannot represent, even after entity escaping. */
function assertXmlSafe(value: string, context: string, field: string): void {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code < 0x20 || code === 0xfffe || code === 0xffff) {
      invalid(context, `${field} contains a character that is not allowed in XML`);
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
        continue;
      }
      invalid(context, `${field} contains an unpaired surrogate`);
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      invalid(context, `${field} contains an unpaired surrogate`);
    }
  }
}

function finiteNumber(raw: RawElement, field: string, context: string): number {
  const value = raw[field];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return invalid(context, `${field} must be a finite number`);
  }
  return value;
}

function positiveNumber(raw: RawElement, field: string, context: string): number {
  const value = raw[field];
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return invalid(context, `${field} must be a finite number greater than 0`);
  }
  return value;
}

function nonNegativeNumber(raw: RawElement, field: string, context: string): number {
  const value = raw[field];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return invalid(context, `${field} must be a finite number greater than or equal to 0`);
  }
  return value;
}

function nonEmptyString(raw: RawElement, field: string, context: string): string {
  const value = raw[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    return invalid(context, `${field} must be a non-empty string`);
  }
  assertXmlSafe(value, context, field);
  return value;
}

function assertAllowedFields(
  raw: RawElement,
  allowed: ReadonlySet<string>,
  context: string,
  subject: string,
): void {
  for (const field of Object.keys(raw)) {
    if (!allowed.has(field)) invalid(context, `unsupported field "${field}" for ${subject}`);
  }
}

function numberAttribute(name: string, value: number): Attribute {
  return [name, formatNumber(value)];
}

function validateRect(raw: RawElement, context: string): ElementGeometry {
  const attributes: Attribute[] = [
    numberAttribute('x', finiteNumber(raw, 'x', context)),
    numberAttribute('y', finiteNumber(raw, 'y', context)),
    numberAttribute('width', positiveNumber(raw, 'width', context)),
    numberAttribute('height', positiveNumber(raw, 'height', context)),
  ];
  if (raw.rx !== undefined)
    attributes.push(numberAttribute('rx', nonNegativeNumber(raw, 'rx', context)));
  if (raw.ry !== undefined)
    attributes.push(numberAttribute('ry', nonNegativeNumber(raw, 'ry', context)));
  return { attributes };
}

function validateCircle(raw: RawElement, context: string): ElementGeometry {
  return {
    attributes: [
      numberAttribute('cx', finiteNumber(raw, 'cx', context)),
      numberAttribute('cy', finiteNumber(raw, 'cy', context)),
      numberAttribute('r', positiveNumber(raw, 'r', context)),
    ],
  };
}

function validateEllipse(raw: RawElement, context: string): ElementGeometry {
  return {
    attributes: [
      numberAttribute('cx', finiteNumber(raw, 'cx', context)),
      numberAttribute('cy', finiteNumber(raw, 'cy', context)),
      numberAttribute('rx', positiveNumber(raw, 'rx', context)),
      numberAttribute('ry', positiveNumber(raw, 'ry', context)),
    ],
  };
}

function validateLine(raw: RawElement, context: string): ElementGeometry {
  return {
    attributes: [
      numberAttribute('x1', finiteNumber(raw, 'x1', context)),
      numberAttribute('y1', finiteNumber(raw, 'y1', context)),
      numberAttribute('x2', finiteNumber(raw, 'x2', context)),
      numberAttribute('y2', finiteNumber(raw, 'y2', context)),
    ],
  };
}

/**
 * Parse an SVG points list such as `"10,20 30,40"` and return a canonical form.
 *
 * Numbers are separated by whitespace and/or a single comma; the list must be
 * non-empty, contain an even number of coordinates, and each number must be
 * finite. Output always uses `x,y` pairs separated by single spaces.
 */
function normalizePoints(value: unknown, context: string): string {
  if (typeof value !== 'string') {
    return invalid(context, 'points must be a non-empty string of numeric coordinate pairs');
  }
  const input = value.trim();
  if (input.length === 0) {
    return invalid(context, 'points must be a non-empty string of numeric coordinate pairs');
  }
  if (!POINTS_PATTERN.test(input)) {
    return invalid(
      context,
      'points must contain finite numbers separated by whitespace or a comma',
    );
  }
  const coordinates: number[] = [];
  for (const token of input.split(/\s*,\s*|\s+/)) {
    if (!SVG_NUMBER_PATTERN.test(token)) {
      return invalid(context, `points contains an invalid coordinate ${JSON.stringify(token)}`);
    }
    const coordinate = Number(token);
    if (!Number.isFinite(coordinate)) {
      return invalid(context, `points coordinate ${JSON.stringify(token)} is not finite`);
    }
    coordinates.push(coordinate);
  }
  if (coordinates.length % 2 !== 0) {
    return invalid(
      context,
      `points must contain an even number of coordinates (found ${coordinates.length})`,
    );
  }
  const pairs: string[] = [];
  for (let index = 0; index < coordinates.length; index += 2) {
    const x = coordinates[index];
    const y = coordinates[index + 1];
    if (x === undefined || y === undefined) {
      return invalid(context, 'points must contain complete coordinate pairs');
    }
    pairs.push(`${formatNumber(x)},${formatNumber(y)}`);
  }
  return pairs.join(' ');
}

function validatePointsElement(raw: RawElement, context: string): ElementGeometry {
  return { attributes: [['points', normalizePoints(raw.points, context)]] };
}

function validatePath(raw: RawElement, context: string): ElementGeometry {
  return { attributes: [['d', nonEmptyString(raw, 'd', context)]] };
}

function normalizeFontWeight(value: unknown, context: string): string {
  const message =
    'fontWeight must be a number from 1 to 1000, a numeric string in that range, or one of "normal", "bold", "bolder", "lighter"';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 1 || value > 1000) return invalid(context, message);
    return formatNumber(value);
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (FONT_WEIGHT_KEYWORDS.has(normalized)) return normalized;
    if (/^\d+(?:\.\d+)?$/.test(normalized)) {
      const numeric = Number(normalized);
      if (Number.isFinite(numeric) && numeric >= 1 && numeric <= 1000) {
        return formatNumber(numeric);
      }
    }
  }
  return invalid(context, message);
}

function normalizeTextAnchor(value: unknown, context: string): string {
  if (typeof value !== 'string' || !TEXT_ANCHORS.has(value)) {
    return invalid(context, 'textAnchor must be one of "start", "middle", or "end"');
  }
  return value;
}

function validateText(raw: RawElement, context: string): ElementGeometry {
  const text = nonEmptyString(raw, 'text', context);
  const attributes: Attribute[] = [
    numberAttribute('x', finiteNumber(raw, 'x', context)),
    numberAttribute('y', finiteNumber(raw, 'y', context)),
  ];
  if (raw.fontSize !== undefined) {
    attributes.push(numberAttribute('font-size', positiveNumber(raw, 'fontSize', context)));
  }
  if (raw.fontFamily !== undefined) {
    attributes.push(['font-family', nonEmptyString(raw, 'fontFamily', context)]);
  }
  if (raw.fontWeight !== undefined) {
    attributes.push(['font-weight', normalizeFontWeight(raw.fontWeight, context)]);
  }
  if (raw.textAnchor !== undefined) {
    attributes.push(['text-anchor', normalizeTextAnchor(raw.textAnchor, context)]);
  }
  return { attributes, text };
}

function defineCodec(
  fields: readonly string[],
  validate: (raw: RawElement, context: string) => ElementGeometry,
): ElementCodec {
  return { allowedFields: new Set([...COMMON_FIELDS, ...fields]), validate };
}

const ELEMENT_CODECS = {
  rect: defineCodec(['x', 'y', 'width', 'height', 'rx', 'ry'], validateRect),
  circle: defineCodec(['cx', 'cy', 'r'], validateCircle),
  ellipse: defineCodec(['cx', 'cy', 'rx', 'ry'], validateEllipse),
  line: defineCodec(['x1', 'y1', 'x2', 'y2'], validateLine),
  polyline: defineCodec(['points'], validatePointsElement),
  polygon: defineCodec(['points'], validatePointsElement),
  path: defineCodec(['d'], validatePath),
  text: defineCodec(
    ['x', 'y', 'text', 'fontSize', 'fontFamily', 'fontWeight', 'textAnchor'],
    validateText,
  ),
} satisfies Record<SketchElementType, ElementCodec>;

const ELEMENT_TYPES = Object.keys(ELEMENT_CODECS) as readonly SketchElementType[];

function isElementType(value: unknown): value is SketchElementType {
  return typeof value === 'string' && (ELEMENT_TYPES as readonly string[]).includes(value);
}

function normalizePaint(raw: RawElement, context: string): Attribute[] {
  const paint: Attribute[] = [];
  if (raw.fill !== undefined) paint.push(['fill', nonEmptyString(raw, 'fill', context)]);
  if (raw.stroke !== undefined) paint.push(['stroke', nonEmptyString(raw, 'stroke', context)]);
  if (raw.strokeWidth !== undefined) {
    paint.push(['stroke-width', formatNumber(positiveNumber(raw, 'strokeWidth', context))]);
  }
  if (raw.opacity !== undefined) {
    const opacity = finiteNumber(raw, 'opacity', context);
    if (opacity < 0 || opacity > 1) {
      return invalid(context, 'opacity must be a finite number between 0 and 1');
    }
    paint.push(['opacity', formatNumber(opacity)]);
  }
  return paint;
}

function validateId(
  raw: RawElement,
  context: string,
  index: number,
  seenIds: Map<string, number>,
): string | undefined {
  const id = raw.id;
  if (id === undefined) return undefined;
  if (typeof id !== 'string' || id.trim().length === 0) {
    return invalid(context, 'id must be a non-empty string');
  }
  assertXmlSafe(id, context, 'id');
  const firstIndex = seenIds.get(id);
  if (firstIndex !== undefined) {
    return invalid(
      context,
      `duplicate id ${JSON.stringify(id)} (already used by elements[${firstIndex}])`,
    );
  }
  seenIds.set(id, index);
  return id;
}

function normalizeElement(
  value: unknown,
  index: number,
  seenIds: Map<string, number>,
): NormalizedElement {
  const location = `SketchScene.elements[${index}]`;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return invalid(location, 'element must be an object with a string type');
  }
  const raw = value as RawElement;
  const type = raw.type;
  if (!isElementType(type)) {
    return invalid(
      location,
      `type must be one of ${ELEMENT_TYPES.map((name) => `"${name}"`).join(', ')}`,
    );
  }
  const context = `${location} (${type})`;
  const codec = ELEMENT_CODECS[type];
  assertAllowedFields(raw, codec.allowedFields, context, type);
  const id = validateId(raw, context, index, seenIds);
  const geometry = codec.validate(raw, context);
  const attributes: Attribute[] = [];
  if (id !== undefined) attributes.push(['id', id]);
  attributes.push(...geometry.attributes, ...normalizePaint(raw, context));
  return { tag: type, attributes, text: geometry.text };
}

function normalizeScene(scene: SketchScene): NormalizedScene {
  if (scene === null || typeof scene !== 'object' || Array.isArray(scene)) {
    return invalid(SCENE_CONTEXT, 'scene must be an object');
  }
  const raw = scene as unknown as RawElement;
  assertAllowedFields(raw, SCENE_FIELDS, SCENE_CONTEXT, 'scene');
  const width = positiveNumber(raw, 'width', SCENE_CONTEXT);
  const height = positiveNumber(raw, 'height', SCENE_CONTEXT);
  const background =
    raw.background === undefined ? undefined : nonEmptyString(raw, 'background', SCENE_CONTEXT);
  const rawElements = raw.elements;
  if (!Array.isArray(rawElements)) {
    return invalid(SCENE_CONTEXT, 'elements must be an array');
  }
  const seenIds = new Map<string, number>();
  const elements: NormalizedElement[] = [];
  for (let index = 0; index < rawElements.length; index += 1) {
    elements.push(normalizeElement(rawElements[index], index, seenIds));
  }
  return { width, height, background, elements };
}

function renderNormalized(scene: NormalizedScene): string {
  const width = formatNumber(scene.width);
  const height = formatNumber(scene.height);
  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  ];
  if (scene.background !== undefined) {
    lines.push(
      `  <rect x="0" y="0" width="${width}" height="${height}" fill="${escapeXml(scene.background)}"/>`,
    );
  }
  for (const element of scene.elements) {
    const attributes = element.attributes
      .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
      .join('');
    if (element.text === undefined) {
      lines.push(`  <${element.tag}${attributes}/>`);
    } else {
      lines.push(`  <${element.tag}${attributes}>${escapeXml(element.text)}</${element.tag}>`);
    }
  }
  lines.push('</svg>');
  return lines.join('\n');
}

/**
 * Validates a {@link SketchScene} and serializes it to a standalone SVG string.
 *
 * Only the fields declared by the scene model can reach the output, so event
 * handlers and arbitrary attributes are impossible. Validation throws an
 * `Error` naming the scene path and the offending field; rendering is pure and
 * deterministic.
 */
export class SvgSceneRenderer {
  render(scene: SketchScene): RenderResult {
    const normalized = normalizeScene(scene);
    return { svg: renderNormalized(normalized), elements: normalized.elements.length };
  }
}
