// Warnings for statements that parse but draw nothing (pitfall 22). The parser reports them;
// none changes what is accepted or rejected (v12 parity).
import type { Range } from '@mermaid-js/core/parser-kit';
import type { StateModel } from './model.ts';
import type { Scope } from './names.ts';

/** Where the warnings go: the parse's diagnostics. */
interface Sink {
  warning(code: string, message: string, range: Range): unknown;
}

/** `classDef`, `class`, `style` and `click` inside a composite: v12 reads them at the top only. */
export function ignoredInComposite(
  sink: Sink,
  keyword: string,
  scope: Scope | undefined,
  at: Range
): void {
  if (!scope) return;
  sink.warning(
    'IGNORED_IN_COMPOSITE',
    `\`${keyword}\` inside composite state \`${scope.name}\` does nothing (v12 ignores it too): move it to the top level.`,
    at
  );
}

/** In a composite v12's lexer has no `click` keyword: the line reads as state names. */
export function clickInComposite(
  sink: Sink,
  scope: Scope | undefined,
  id: string,
  at: Range
): void {
  if (!scope || id.trim() !== 'click') return;
  sink.warning(
    'IGNORED_IN_COMPOSITE',
    `\`click\` inside composite state \`${scope.name}\` is no link: v12 reads the line as state names, and so does v13. Move it to the top level.`,
    at
  );
}

export function scaleIgnored(sink: Sink, at: Range): void {
  sink.warning(
    'SCALE_IGNORED',
    '`scale … width` does nothing (v12 ignores it too): set the width with `state.useMaxWidth` or the container instead.',
    at
  );
}

/** A `state X` line on its own. */
export interface Declared {
  name: string;
  range: Range;
  /**
   * The words after `state` as written, when the line has more than one: v12's lexer reads
   * each as its own `state X` (#362), and the line gets one warning (D609).
   */
  words?: string;
  /**
   * The line's last word, when a `{` follows it (on the line or the next): v12 makes that word
   * a composite state of its own, which holds the block (mermaid-js/mermaid#4061). `words`
   * then ends with it.
   */
  opens?: string;
}

/** The name the warning gives the line's first word: without the colon of `state A: text`. */
const firstName = (first: string): string => (first.endsWith(':') ? first.slice(0, -1) : first);

/** How to write composite state `id` with the label `text`, the `{` after it. */
function labelled(id: string, text: string): string {
  if (text === '') return `Write \`state ${id} {\`.`;
  // A `"` would end the quoted label, so the text goes on a line of its own.
  const write = text.includes('"')
    ? `Write \`${id} : ${text}\` on a line of its own, then \`state ${id} {\`,`
    : `Write \`state "${text}" as ${id} {\``;
  return `${write} to show \`${text}\` on composite state \`${id}\`.`;
}

/**
 * `state A : text {` or `state A B {`, the `{` on the line or the next: the block goes to the
 * last word, a composite of its own, not to A (mermaid-js/mermaid#4061).
 */
function blockMessage(first: string, words: string, opens: string): string {
  const id = firstName(first);
  if (id === '') {
    // `state : text {`: no state name before the colon.
    return `\`state ${words}\` names no state before \`:\`: v12 reads \`${opens}\` as the name of a composite state, which holds the block (v13 reads it the same way). ${labelled('<id>', words.slice(1).trim())}`;
  }
  const before = `v12 reads \`${opens}\` as the name of a composite state, so the block belongs to \`${opens}\`, not to \`${id}\` (v13 reads it the same way).`;
  const rest = words.slice(id.length).trim();
  if (!rest.startsWith(':')) {
    return `\`state ${words}\` does not open a block for \`${id}\`: ${before} Write one name before the \`{\`, such as \`state ${id} {\`.`;
  }
  return `\`state ${words}\` does not label \`${id}\`: ${before} ${labelled(id, rest.slice(1).trim())}`;
}

/** `state A B` or `state A: text`: the line draws nothing of its own, whatever else draws A. */
function lineMessage(first: string, words: string, opens: string | undefined): string {
  if (opens !== undefined) return blockMessage(first, words, opens);
  const id = firstName(first);
  const rest = words.slice(id.length).trim();
  if (rest.startsWith(':')) {
    const text = rest.slice(1).trim() || 'text';
    return `\`state ${words}\` is not read: \`state\` takes no description, so the text after \`:\` is not drawn (v12 ignores it too). Write \`${id} : ${text}\`, without \`state\`.`;
  }
  return `\`state ${words}\` declares nothing: v12 reads each word after \`state\` as a \`state X\` line of its own, and those draw nothing. Write one state per line, and mention it in a transition or give it a description, e.g. \`${id} : text\`.`;
}

/**
 * Once the model is built: `state X` lines that draw nothing (`STATE_NOT_DRAWN`) and top-level
 * `click` links on a composite or an undrawn state (`LINK_NOT_DRAWN`; the renderer links
 * simple states only).
 */
export function undrawnNotices(
  sink: Sink,
  model: StateModel,
  declared: readonly Declared[],
  clicks: readonly (readonly [string, Range])[]
): void {
  const drawn = new Set(model.states.map((s) => s.id));
  for (const { name, range, words, opens } of declared) {
    if (words !== undefined) {
      sink.warning('STATE_NOT_DRAWN', lineMessage(name, words, opens), range);
      continue;
    }
    if (drawn.has(name)) continue;
    sink.warning(
      'STATE_NOT_DRAWN',
      `\`state ${name}\` on its own declares nothing, so \`${name}\` is not drawn: mention it in a transition or give it a description, e.g. \`${name} : text\`.`,
      range
    );
  }
  const composites = new Set(model.states.filter((s) => s.kind === 'composite').map((s) => s.id));
  for (const [name, range] of clicks) {
    if (composites.has(name)) {
      sink.warning(
        'LINK_NOT_DRAWN',
        `\`${name}\` is a composite state, and only simple states take a \`click\` link: this one is not drawn.`,
        range
      );
    } else if (!drawn.has(name)) {
      sink.warning(
        'LINK_NOT_DRAWN',
        `\`${name}\` is not drawn, so its \`click\` link is not either: mention it in a transition or give it a description.`,
        range
      );
    }
  }
}
