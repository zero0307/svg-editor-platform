import type { SketchScene } from '@svgframe/svg-tools';

/** The scene prompt used by the VSCode language-model drawing command. */
const PROMPT = [
  "You turn a user's natural-language drawing request into a JSON scene for an SVG renderer.",
  'Return only one valid JSON object. Do not return Markdown fences, explanations, or SVG markup.',
  'Top-level fields: "width" and "height" (positive numbers), "background" (optional paint string), "elements" (array in paint order; later elements appear on top).',
  'Supported element types: rect (x,y,width,height and optional rx,ry); circle (cx,cy,r); ellipse (cx,cy,rx,ry); line (x1,y1,x2,y2); polyline or polygon (points as "x,y x,y"); path (d); text (x,y,text and optional fontSize,fontFamily,fontWeight,textAnchor).',
  'Every element also accepts optional id, fill, stroke, strokeWidth and opacity.',
  'Use absolute scene coordinates with (0,0) at the top-left, x increasing right and y increasing down. Leave space around text and cards.',
  'Arrowheads can be drawn as a line followed by a small filled polygon. Keep the scene layout clear and deliberately positioned.',
].join('\n');

/**
 * Builds and parses the structured scene used by the VSCode drawing command.
 *
 * The host's language model handles natural-language understanding, just as the
 * DSH agent does for `svg_sketch_create`; this class only carries the prompt
 * contract and extracts the JSON object from the model response.
 */
export class SvgSketchPrompt {
  static build(description: string): string {
    const request = description.trim();
    if (request.length === 0) throw new Error('The drawing description must not be empty.');
    return `${PROMPT}\n\nUser request:\n${request}`;
  }

  static parse(response: string): SketchScene {
    if (response.trim().length === 0)
      throw new Error('The language model returned an empty response.');
    const start = response.indexOf('{');
    const end = response.lastIndexOf('}');
    if (start < 0 || end <= start) {
      throw new Error('The language model response did not contain a JSON scene object.');
    }
    let candidate: unknown;
    try {
      candidate = JSON.parse(response.slice(start, end + 1));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`The language model response did not contain valid JSON: ${detail}`);
    }
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error('The language model response must be a JSON object.');
    }
    return candidate as SketchScene;
  }
}
