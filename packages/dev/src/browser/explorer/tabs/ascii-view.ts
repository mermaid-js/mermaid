/**
 * What the ASCII tab (`./ascii.ts`) shows, as plain functions of the render outcomes, so the
 * unit spec can check them without a DOM.
 */
import type { AsciiOutcome } from '../render.ts';
import type { ViewerContext } from './context.ts';
import { messagesOf, type Message } from './messages.ts';

/** What the text pane shows for one text render. */
export type AsciiPane =
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly columns: number;
      readonly summary: string;
    }
  | { readonly kind: 'error'; readonly code: string; readonly message: string };

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The text pane's content: the text and a `columns × rows · N warnings` line, or the error. */
export function asciiPane(outcome: AsciiOutcome | undefined): AsciiPane {
  if (!outcome) return { kind: 'empty' };
  if (!outcome.ok) {
    const code = outcome.mermaidError ? outcome.mermaidError.code : 'ERROR';
    return { kind: 'error', code, message: outcome.error.message };
  }
  const { text, columns, rows } = outcome.result;
  const summary = `${columns} × ${rows} · ${plural(outcome.warnings.length, 'warning')}`;
  return { kind: 'text', text, columns, summary };
}

/** The two ruler lines over `columns` cells: tens at every tenth column, then units. */
export function rulerLines(columns: number): readonly [string, string] {
  let tens = '';
  let units = '';
  for (let c = 1; c <= columns; c++) {
    tens += c % 10 === 0 ? String((c / 10) % 10) : ' ';
    units += String(c % 10);
  }
  return [tens.trimEnd(), units];
}

/** Both renders' Messages (the shell's SVG render first), each marked with its source. */
export function asciiMessages(
  ctx: Pick<ViewerContext, 'outcome' | 'text'> | undefined,
  ascii: AsciiOutcome | undefined
): Message[] {
  const text = ctx?.text ?? '';
  return [
    ...messagesOf(ctx?.outcome, text).map((m) => ({ ...m, source: 'svg' })),
    ...messagesOf(ascii, text).map((m) => ({ ...m, source: 'ascii' })),
  ];
}

/**
 * Copies `text` and says how that went. `clipboard` is `navigator.clipboard`, which the browser
 * leaves undefined outside a secure context: a dev server reached over plain http by a host name
 * other than localhost.
 */
export async function copyText(
  text: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined
): Promise<string> {
  if (!clipboard) return 'Clipboard needs https or localhost';
  try {
    await clipboard.writeText(text);
    return 'Copied';
  } catch {
    return 'Clipboard blocked';
  }
}
