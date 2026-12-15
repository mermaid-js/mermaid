// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
/**
 * Label measurement and message text formatting for ZenUML layout.
 * Measures every label upfront through {@link readLabel} and {@link layoutLabel} using `ctx.measurer`.
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  layoutLabel,
  Style,
  type FontKey,
  type LabelRole,
  type MeasuredLabel,
  type Run,
} from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { resolveEmoji } from '../emoji.ts';
import type { ZenumlCreateMessage, ZenumlSyncMessage } from '../model.ts';

/** Minimal context slice required by ZenUML layout. */
export type ZenumlLayoutContext = Pick<
  RenderContext,
  'config' | 'measurer' | 'units' | 'theme' | 'warn' | 'inline'
> &
  Partial<Pick<RenderContext, 'limits'>> & { readonly spend?: (steps: number) => void };

export interface ZenumlFonts {
  readonly main: FontKey;
  readonly small: FontKey;
  readonly bold: FontKey;
  readonly title: FontKey;
}

const WEIGHT_NORMAL = 400;
const WEIGHT_BOLD = 700;

/** Derives the font keys used for measuring ZenUML labels in `px` or `cell` mode. */
export function zenumlFonts(ctx: ZenumlLayoutContext): ZenumlFonts {
  const family = ctx.theme.value('zenumlFontFamily');
  const baseSize = ctx.units.id === 'cell' ? 1 : ctx.theme.number('fontSize');
  const size = Number.isFinite(baseSize) && baseSize > 0 ? baseSize : 14;
  const smallSize = ctx.units.id === 'cell' ? 1 : Math.max(11, Math.round(size * 0.85));
  const titleSize = ctx.units.id === 'cell' ? 1 : size;
  return {
    main: { family, size: ctx.units.id === 'cell' ? size : size + 1, weight: WEIGHT_NORMAL },
    small: { family, size: smallSize, weight: WEIGHT_NORMAL },
    bold: { family, size, weight: ctx.units.id === 'cell' ? WEIGHT_BOLD : WEIGHT_NORMAL },
    title: { family, size: titleSize, weight: WEIGHT_NORMAL },
  };
}

/**
 * Measures a label through `readLabel` + `layoutLabel` with the context's measurer. Known `[name]`
 * shortcodes become emoji first, unless `emoji` is false (text already resolved).
 */
export function measureText(
  text: string,
  font: FontKey,
  ctx: ZenumlLayoutContext,
  maxWidth = Infinity,
  role?: LabelRole,
  emoji = true
): MeasuredLabel {
  const source = readLabel(emoji ? resolveEmoji(text) : text, undefined, ctx);
  return layoutLabel(source.text, font, maxWidth, ctx.measurer, {
    ...source,
    inline: ctx.inline,
    role,
  });
}

export type CommentRun = Run & {
  readonly dx?: number;

  readonly isolated?: true;
};

export interface MeasuredComment extends MeasuredLabel {
  readonly lines: CommentRun[][];
  readonly codeBoxes?: readonly (readonly { x: number; width: number }[])[];
}

// Code padding follow ZenUML Core src/svg/components/comment.ts.
import { COMMENT_CODE_PADDING } from './metrics.ts';
function literalCommentRun(run: Run): Run {
  const { attrs, ...contents } = run;
  const { 'font-family': _, ...rest } = attrs ?? {};
  return {
    ...contents,
    ...(Object.keys(rest).length ? { attrs: rest } : {}),
    style: run.style & ~Style.Mono,
  };
}

/** SVG comments use the native, sanitised Markdown label reader. */
export function measureCoreComment(
  text: string,
  font: FontKey,
  ctx: ZenumlLayoutContext
): MeasuredComment {
  const source = readLabel(text, { markdown: true }, ctx);
  const box = layoutLabel(source.text, font, Infinity, ctx.measurer, source);
  if (box.lines.some((line) => line.some((run) => run.kind === 'box'))) return box;
  if (!box.lines.some((line) => line.some((run) => run.style & Style.Mono))) return box;

  const codeBoxes: { x: number; width: number }[][] = [];
  const widths: number[] = [];
  const lines = box.lines.map((line, index) => {
    const runs: CommentRun[] = [];
    const backgrounds: { x: number; width: number }[] = [];
    let x = box.indents[index] ?? 0;
    let pending = 0;
    for (const run of line) {
      if (!run.text && run.kind !== 'box') continue;
      if (!(run.style & Style.Mono)) {
        runs.push(pending ? { ...run, dx: pending } : run);
        x += run.width;
        pending = 0;
        continue;
      }

      const literal = literalCommentRun(run);
      const width = ctx.measurer.width(literal.text, font, literal.style);
      const start = x;
      runs.push({ ...literal, width, isolated: true, dx: pending + COMMENT_CODE_PADDING });
      x += 2 * COMMENT_CODE_PADDING + width;
      pending = COMMENT_CODE_PADDING;
      backgrounds.push({ x: start, width: x - start });
    }
    codeBoxes.push(backgrounds);
    widths.push(x);
    return runs;
  });
  return { ...box, lines, codeBoxes, widths, width: Math.max(0, ...widths) };
}

/**
 * Core has two width policies: unrounded for individual SVG labels, and rounded after
 * measuring a whole call when sizing participant gaps. The injected backend owns shaping.
 */
export function coreTextWidth(
  text: string,
  font: FontKey,
  ctx: Pick<ZenumlLayoutContext, 'measurer'>,
  purpose: 'svg' | 'column-gap'
): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  const width = ctx.measurer.width(trimmed, font, 0);
  return purpose === 'column-gap' ? Math.round(width) : width;
}

export interface MeasuredFragmentText {
  readonly text: string;
  readonly fontSize: number;
  readonly width: number;
}

export function measureFragmentText(
  label: string,
  font: FontKey,
  ctx: ZenumlLayoutContext,
  smallCaps = true
): MeasuredFragmentText {
  // Match the scale of synthesized small caps with ordinary uppercase glyphs.
  const text = smallCaps ? label.toUpperCase() : label;
  const fontSize = smallCaps ? Math.round(font.size * 70) / 100 : font.size;
  return { text, fontSize, width: coreTextWidth(text, { ...font, size: fontSize }, ctx, 'svg') };
}

// From ZenUML Core src/utils/StringUtil.ts, formatText. Keep the original
// spelling in the AST and use formatted signatures for pixel layout only.
// Later passes match at most one space because the first pass collapses whitespace.
function formatCoreText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/ ?([,;.]) ?/g, '$1')
    .replace(/ ?(\() ?| ?(\))/g, '$1$2')
    .trimEnd();
}

/** Formats a synchronous call label as `method(args)`, or `method`. */
export function formatSyncLabel(stmt: ZenumlSyncMessage, cells = true): string {
  if (stmt.args === undefined) return stmt.method;
  const label = `${stmt.method}(${stmt.args})`;
  return cells ? label : formatCoreText(label);
}

/** Formats a creation label with the display parameters used by the target renderer. */
export function formatCreateLabel(stmt: ZenumlCreateMessage, cells = true): string {
  const args = stmt.args ?? '';
  if (!cells) {
    const label = formatCoreText(`(${args})`).slice(1, -1);
    return `«${label || 'create'}»`;
  }
  const type = stmt.assignee === undefined ? stmt.to : stmt.to.slice(stmt.assignee.length + 1);
  return `new ${type}(${args})`;
}

/**
 * Whether a call draws an implicit return for its assignment: ZenUML draws one for every
 * assigned call except a self call, labelled with the variable name only.
 */
export function assignmentReturn(
  stmt: ZenumlSyncMessage | ZenumlCreateMessage
): string | undefined {
  return stmt.assignee !== undefined && stmt.from !== stmt.to ? stmt.assignee : undefined;
}

/** Rounds a coordinate up to whole cells in ASCII mode; returns `value` as-is in `px` mode. */
export function snap(value: number, cells: boolean): number {
  return cells ? Math.ceil(value) : value;
}

/** Halves a dimension, flooring to a whole cell in ASCII mode. */
export function half(value: number, cells: boolean): number {
  return cells ? Math.floor(value / 2) : value / 2;
}
