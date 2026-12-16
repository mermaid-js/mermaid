/**
 * The shared edge-path step for line hops (D537): every edge-drawing diagram draws its edge lines
 * through `SvgWriter.outline('edge', 'path', …)` (D302), or `SvgWriter.plainEdge` where they are
 * never sketched (#655), so hops are found there, for every diagram, on either writer backing. A
 * hop on an early edge can depend on a later one, so the step writes everything through at once
 * and only notes each edge line's path data; `finish` then puts the hopped path data in the
 * finished markup, in place of the lines that give way.
 * Hops never need the tree writer: a render without hops never gets here.
 */
import { pathBuilder } from '../../svg/path.ts';
import type { Attrs } from '../../svg/types.ts';
import type { StreamSvgWriter, TreeSvgWriter } from '../../svg/writer.ts';
import { hopPaths, parsePath, type HopStyle } from './hops.ts';

/** Shifts `d` so its initial point is at `(0, 0)`, matching `<animateMotion path="...">`. */
function toOriginPath(d: string): string {
  const commands = parsePath(d);
  if (!commands) return d;
  const x0 = commands[0]!.args[0]!;
  const y0 = commands[0]!.args[1]!;
  const p = pathBuilder();
  for (const { op, args: n } of commands) {
    if (op === 'M') p.moveTo(n[0]! - x0, n[1]! - y0);
    else if (op === 'L') p.lineTo(n[0]! - x0, n[1]! - y0);
    else if (op === 'C')
      p.curveTo(n[0]! - x0, n[1]! - y0, n[2]! - x0, n[3]! - y0, n[4]! - x0, n[5]! - y0);
    else if (op === 'Q') p.quadTo(n[0]! - x0, n[1]! - y0, n[2]! - x0, n[3]! - y0);
    else if (op === 'A')
      p.arcTo(n[0]!, n[1]!, n[2]!, n[3]! !== 0, n[4]! !== 0, n[5]! - x0, n[6]! - y0);
    else p.close();
  }
  return p.done();
}

/** Rewrites step highlight `d` and `<animateMotion path>` inside one hopped edge's `<g>`. */
function syncStepMarks(chunk: string, oldD: string, newD: string): string {
  const updated = chunk.replace(` d="${oldD}"`, ` d="${newD}"`);
  return updated.replace(
    /<animateMotion path="[^"]*"/,
    `<animateMotion path="${toOriginPath(newD)}"`
  );
}

/** One edge line: its path data as written, its coordinate frame, and whether its `<g>` carries step marks. */
interface Line {
  readonly d: string;
  readonly frame: number;
  hasStep?: boolean;
}

/** Computes hopped path replacements grouped by coordinate frame. */
function computeHops(lines: readonly Line[], style: HopStyle): Map<Line, string> {
  const hopped = new Map<Line, string>();
  const byFrame = new Map<number, Line[]>();
  for (const line of lines) {
    const list = byFrame.get(line.frame) ?? [];
    byFrame.set(line.frame, list);
    list.push(line);
  }
  for (const list of byFrame.values())
    hopPaths(
      list.map((l) => l.d),
      style
    ).forEach((d, i) => {
      if (d !== undefined) hopped.set(list[i]!, d);
    });
  return hopped;
}

/** Rewrites a step edge's `<g>` tail after its main `d` attribute, returning the rewritten slice and end index. */
function rewriteStepEdge(
  svg: string,
  after: number,
  oldD: string,
  newD: string | undefined
): { readonly tail: string; readonly next: number } {
  const groupEnd = svg.indexOf('</g>', after);
  if (groupEnd < 0) return { tail: '', next: after };
  const chunk = svg.slice(after, groupEnd);
  return { tail: newD === undefined ? chunk : syncStepMarks(chunk, oldD, newD), next: groupEnd };
}

/** Applies hopped edge paths (and any matching step marks inside the same `<g>`) to `svg`. */
function applyHops(svg: string, lines: readonly Line[], hopped: ReadonlyMap<Line, string>): string {
  // The lines are in the markup in drawing order: each is looked for after the one before.
  // (A path elsewhere with the very same data, drawn before its edge line, would be taken
  // for it; edge lines start and end on node borders, so none does in practice.)
  let out = '';
  let at = 0;
  for (const line of lines) {
    const written = ` d="${line.d}"`;
    const i = svg.indexOf(written, at);
    if (i < 0) continue;
    const after = i + written.length;
    const d = hopped.get(line);
    out += svg.slice(at, i) + (d === undefined ? written : ` d="${d}"`);
    if (line.hasStep) {
      const step = rewriteStepEdge(svg, after, line.d, d);
      out += step.tail;
      at = step.next;
    } else {
      at = after;
    }
  }
  return out + svg.slice(at);
}

/**
 * Wraps `w` so edge lines drawn in one coordinate frame hop over each other in `style`. A frame
 * is the space under the nearest element with a `transform` (or the root): only lines in the
 * same frame are compared, since their numbers are in the same space. Every call goes straight
 * through to `w`; `finish` returns `w`'s markup with the hopped lines' new path data. A line an
 * outline drawer redraws (hand-drawn) is not in the markup as written, so it keeps its own
 * drawing. On the tree backing, `postRender` hooks see the lines before their hops.
 */
export function hopWriter<W extends StreamSvgWriter | TreeSvgWriter>(w: W, style: HopStyle): W {
  const lines: Line[] = [];
  const frames = [0];
  let next = 0;
  let currentEdge: Line | undefined;
  let edgeDepth = 0;
  const top = (): number => frames[frames.length - 1]!;
  const note = (attrs: Attrs | undefined): void => {
    if (typeof attrs?.d === 'string') {
      const line: Line = { d: attrs.d, frame: attrs.transform === undefined ? top() : ++next };
      lines.push(line);
      currentEdge = line;
      edgeDepth = frames.length;
    }
  };
  const markStep = (tag: string, attrs: Attrs | undefined): void => {
    if (currentEdge && tag === 'path' && attrs?.class === 'edge-step-highlight')
      currentEdge.hasStep = true;
  };
  const done = (svg: string): string => {
    if (lines.length < 2) return svg;
    const hopped = computeHops(lines, style);
    return hopped.size === 0 ? svg : applyHops(svg, lines, hopped);
  };
  const writer: StreamSvgWriter & Partial<TreeSvgWriter> = {
    open(tag, attrs) {
      markStep(tag, attrs);
      frames.push(attrs?.transform === undefined ? top() : ++next);
      w.open(tag, attrs);
    },
    close() {
      frames.pop();
      if (frames.length < edgeDepth) currentEdge = undefined;
      w.close();
    },
    leaf(tag, attrs) {
      markStep(tag, attrs);
      w.leaf(tag, attrs);
    },
    outline(role, tag, attrs) {
      if (role === 'edge' && tag === 'path') note(attrs);
      w.outline(role, tag, attrs);
    },
    plainEdge(attrs) {
      note(attrs);
      w.plainEdge(attrs);
    },
    text: (content) => w.text(content),
    label: (box, x, y, attrs) => w.label(box, x, y, attrs),
    path: () => w.path(),
    styleSheet: (css) => w.styleSheet(css),
    linearGradient: (g) => w.linearGradient(g),
    embed: (svg) => w.embed(svg),
    finish: () => done(w.finish()),
    get tree() {
      return (w as Partial<TreeSvgWriter>).tree!;
    },
  };
  return writer as W;
}
