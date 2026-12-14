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
} from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { resolveEmoji } from '../emoji.ts';
import type { ZenumlCreateMessage, ZenumlSyncMessage } from '../model.ts';

/** Minimal context slice required by ZenUML layout. */
export type ZenumlLayoutContext = Pick<
  RenderContext,
  'config' | 'measurer' | 'units' | 'theme' | 'warn' | 'inline'
> &
  Partial<Pick<RenderContext, 'limits'>>;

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

/** SVG comments always use the native, sanitised markdown label reader. */
export function measureCoreComment(
  text: string,
  font: FontKey,
  ctx: ZenumlLayoutContext
): MeasuredLabel {
  const source = readLabel(text, { markdown: true }, ctx);
  const box = layoutLabel(source.text, font, Infinity, ctx.measurer, source);
  if (!box.lines.some((line) => line.some((run) => run.style & Style.Mono))) return box;
  // Core's SVG comment component treats inline code as literal text in the
  // comment font. Keep Mermaid's parsing so markup inside code stays escaped.
  const lines = box.lines.map((line) =>
    line.map((run) => {
      if (!(run.style & Style.Mono)) return run;
      const { attrs, ...contents } = run;
      const { 'font-family': _, ...rest } = attrs ?? {};
      const style = run.style & ~Style.Mono;
      return {
        ...contents,
        ...(Object.keys(rest).length ? { attrs: rest } : {}),
        style,
        width: ctx.measurer.width(run.text, font, style),
      };
    })
  );
  const widths = lines.map((line, index) =>
    line.reduce((width, run) => width + run.width, box.indents[index] ?? 0)
  );
  return { ...box, lines, widths, width: Math.max(0, ...widths) };
}

// ZenUML Core WidthProviderFunc.ts uses SVG glyph boxes for emoji and small caps.
// A match requests the browser capability; it does not segment grapheme clusters.
// eslint-disable-next-line no-misleading-character-class -- Individual variation selectors are intentional.
const CORE_SVG_GLYPHS = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/u;

/**
 * Core has two width policies: unrounded for individual SVG labels, and rounded after
 * measuring a whole call when sizing participant gaps. The injected backend owns shaping.
 */
export function coreTextWidth(
  text: string,
  font: FontKey,
  ctx: Pick<ZenumlLayoutContext, 'measurer'>,
  purpose: 'svg' | 'column-gap' | 'small-caps'
): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  const advance = () => ctx.measurer.width(trimmed, font, 0);
  if (purpose === 'column-gap') return Math.round(advance());
  if (purpose === 'small-caps') {
    return (
      ctx.measurer.svgWidth?.(trimmed, font, 'all-small-caps') ??
      Math.max(advance(), ctx.measurer.width(trimmed.toUpperCase(), font, 0))
    );
  }
  return (
    (CORE_SVG_GLYPHS.test(trimmed) ? ctx.measurer.svgWidth?.(trimmed, font) : undefined) ??
    advance()
  );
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
