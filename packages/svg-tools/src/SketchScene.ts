/** Element kinds a natural-language sketch can contain; each value is also its SVG tag name. */
export type SketchElementType =
  'rect' | 'circle' | 'ellipse' | 'line' | 'polyline' | 'polygon' | 'path' | 'text';

/** Style fields shared by every element. Values are validated by the renderer before serialization. */
export interface SketchStyle {
  /** Optional unique, non-empty element identifier. */
  readonly id?: string;
  /** Fill paint such as `#f4a261` or `none`. Omitted from the SVG when not provided. */
  readonly fill?: string;
  /** Stroke paint such as `#264653`. Omitted from the SVG when not provided. */
  readonly stroke?: string;
  /** Positive stroke width in user units. */
  readonly strokeWidth?: number;
  /** Opacity between 0 (transparent) and 1 (opaque), inclusive. */
  readonly opacity?: number;
}

/** Axis-aligned rectangle with optional rounded corners. Width and height must be positive. */
export interface RectElement extends SketchStyle {
  readonly type: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Horizontal corner radius; must be finite and non-negative when present. */
  readonly rx?: number;
  /** Vertical corner radius; must be finite and non-negative when present. */
  readonly ry?: number;
}

/** Circle with a positive radius. */
export interface CircleElement extends SketchStyle {
  readonly type: 'circle';
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

/** Ellipse with positive horizontal and vertical radii. */
export interface EllipseElement extends SketchStyle {
  readonly type: 'ellipse';
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

/** Straight line segment between two finite points. */
export interface LineElement extends SketchStyle {
  readonly type: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Open polyline whose points are SVG coordinate pairs, for example `"10,20 30,40"`. */
export interface PolylineElement extends SketchStyle {
  readonly type: 'polyline';
  readonly points: string;
}

/** Closed polygon whose points are SVG coordinate pairs, for example `"10,20 30,40"`. */
export interface PolygonElement extends SketchStyle {
  readonly type: 'polygon';
  readonly points: string;
}

/** SVG path using path data such as `"M 0 0 L 20 20"`. The data string must be non-empty. */
export interface PathElement extends SketchStyle {
  readonly type: 'path';
  readonly d: string;
}

/** Horizontal alignment of a text element's anchor point. */
export type SketchTextAnchor = 'start' | 'middle' | 'end';

/** Single-line or multi-line text positioned at its baseline anchor point. */
export interface TextElement extends SketchStyle {
  readonly type: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  /** Positive font size in user units. */
  readonly fontSize?: number;
  /** Non-empty CSS font family list. */
  readonly fontFamily?: string;
  /** CSS font weight: a number from 1 to 1000, a numeric string in that range, or normal/bold/bolder/lighter. */
  readonly fontWeight?: number | string;
  /** Text anchor: start, middle, or end. */
  readonly textAnchor?: SketchTextAnchor;
}

/** Any drawable element of a sketch scene, discriminated by its SVG tag name in `type`. */
export type SketchElement =
  | RectElement
  | CircleElement
  | EllipseElement
  | LineElement
  | PolylineElement
  | PolygonElement
  | PathElement
  | TextElement;

/** An SVG canvas and the elements drawn on it, in paint order. */
export interface SketchScene {
  /** Canvas width in user units; must be finite and positive. */
  readonly width: number;
  /** Canvas height in user units; must be finite and positive. */
  readonly height: number;
  /** Optional full-canvas fill paint, drawn behind every element as a background rectangle. */
  readonly background?: string;
  /** Elements to render, back to front. */
  readonly elements: readonly SketchElement[];
}
