// The label handler (D797): how a label as written is read, by one rule for every diagram type.
// It gives the text and the mode that `layoutLabel` lays out. Line breaks are settled here, so
// that a written `\n` breaks the line in every label, as `<br>` does. `markdownAlwaysOn`, the one
// switch that makes every label markdown, is read here and nowhere else.
import type { ResolvedConfig } from '../config/resolve.ts';
import { SPACE } from '../parser-kit/char-codes.ts';
import type { LabelMarkup } from './label.ts';

const GT = 0x3e;

/** What the caller knows about one label besides its text. */
export interface LabelSourceOptions {
  /**
   * Set when a parser already found a quoted markdown string (`"`…`"`) and gives the label
   * without its wrapper.
   */
  readonly markdown?: boolean;
}

/**
 * The part of the resolved config the handler reads (D799). A diagram passes its `ctx.config`
 * as it is and never reads the key itself: config resolution has already put a diagram
 * section's `markdownAlwaysOn` on the top level.
 */
export type LabelConfig = Pick<ResolvedConfig, 'markdownAlwaysOn'> & {
  readonly imageLabels?: boolean;
};

/** A label as `layoutLabel` takes it: pass `text` as the source and the rest as its options. */
export interface LabelSource {
  /** The label, with each written `\n` already a break, except in math. */
  readonly text: string;
  readonly markup: LabelMarkup;
}

const RE_QUOTED_MARKDOWN = /^"`([^`]*)`"$/;
// A written `\n` (a backslash and an `n`, either case, as core's plain lines read it), or math,
// whose TeX holds such pairs (`\neq`) and is passed over.
const RE_WRITTEN_BREAK = /\$\$[\s\S]*?\$\$|\\n/gi;
const RE_BLANK_LINES = /\n\s*\n/g;
const RE_BR = /^<br\s*\/?>$/i;
// A label without these is read as written: no markdown string (its backtick), written break
// (its backslash) or blank line, and (on its last char) no blank (`<= 32`) or `<br>` (`>`).
const RE_READ = /[`\\\n]/;
// Union of RE_READ (`\n) and markdown-warning's RE_MAY_WARN (*_<]).
const RE_PLAIN_FAST = /[`\\\n*_<\]]/;

/**
 * True when `label` is plain text as written, needs no line-break or entity preprocessing, and
 * cannot trigger markdown or HTML-only warnings (D797, D799).
 */
export function plainAsWritten(
  label: string,
  options?: LabelSourceOptions,
  config?: LabelConfig
): boolean {
  if (options?.markdown || config?.markdownAlwaysOn) return false;
  // Not `> SPACE`: the empty label (`NaN`) reads as itself too.
  return !(label.charCodeAt(label.length - 1) <= SPACE) && !RE_PLAIN_FAST.test(label);
}

/** `text` without the blanks and `<br>`s at its end. */
export function withoutEndBreaks(text: string): string {
  // Each pass steps back over blanks and one `<br>`; `<` and `>` past the start read as no match.
  for (let end = text.length; ; ) {
    while (text.charCodeAt(end - 1) <= SPACE) end--;
    const open = text.charCodeAt(end - 1) === GT ? text.lastIndexOf('<', end - 1) : -1;
    if (open < 0 || !RE_BR.test(text.slice(open, end)))
      return end === text.length ? text : text.slice(0, end);
    end = open;
  }
}

/**
 * Reads a label as written (D797). A quoted markdown string (`"`…`"`, with no backtick inside
 * the outer pair), or a label a parser marked as one, is `markdown`, without its wrapper. Any
 * other label is `plain`: tags draw and entities decode, and markdown is text. Bare backticks
 * are no markdown string, so they are drawn as written (D798).
 *
 * In every label a written `\n` breaks the line as `<br>` does, except inside `$$…$$` math.
 * Blank lines between written lines, and the breaks at the end, are dropped.
 *
 * `config` is the render's resolved config (`ctx.config`), passed as it is. With
 * `markdownAlwaysOn` set, every label is `markdown`, as a markdown string is; a quoted one is
 * still unwrapped, and line breaks are read as without it.
 */
export function labelSource(
  label: string,
  options?: LabelSourceOptions,
  config?: LabelConfig
): LabelSource {
  const last = label.charCodeAt(label.length - 1);
  const md = Boolean(options?.markdown) || Boolean(config?.markdownAlwaysOn);
  if (!(last <= SPACE || last === GT || RE_READ.test(label)))
    return { text: label, markup: md ? 'markdown' : 'plain' };
  // A markdown string has backticks, so a label with nothing to read is none.
  const quoted =
    options?.markdown || !label.includes('`')
      ? undefined
      : RE_QUOTED_MARKDOWN.exec(label.trim())?.[1];
  let text = quoted ?? label;
  if (text.includes('\\')) text = text.replace(RE_WRITTEN_BREAK, (m) => (m[2] ? m : '<br>'));
  if (text.includes('\n')) text = text.replace(RE_BLANK_LINES, '\n');
  return {
    text: withoutEndBreaks(text),
    markup: md || quoted !== undefined ? 'markdown' : 'plain',
  };
}
