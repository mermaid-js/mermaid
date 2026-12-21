import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildLexer, parseGrammar } from '@mermaid-js/gen-grammar';
import type { LexToken, ModeLexer } from '@mermaid-js/gen-grammar';
import { loadDivergences } from '../divergences.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import {
  EVENTMODELING_GRAMMAR_PATH,
  eventModelingLexerInput,
  grammarTokens,
  HIDDEN,
} from './grammar/eventmodeling-grammar.ts';

/**
 * #8653, taken ahead of the oracle bump: event modeling data closes at its balanced closer
 * rather than the last closer on the line, an indented `}` closes a data block, and `gwt`
 * takes a label, qualified step names and step payloads. The oracle is pinned to
 * `@mermaid-js/parser@2.0.1`, which has none of those rules.
 *
 * The accept/reject entries of `divergences/eventmodeling.json` that #8653 owns are the
 * verdict differences. `D8653_LEXER_IDS` adds the cases whose token streams differ while both
 * sides reject the source (a data token is lexed where the grammar cannot use one). Gates that
 * compare with the capture leave the listed streams or verdicts out, and check that each still
 * differs, so the lists cannot go stale. The oracle bump that carries the fix removes them.
 */
const divergences = loadDivergences(fileURLToPath(DIVERGENCES_DIR));

export const D8653_OUTCOMES: ReadonlySet<string> = new Set(
  divergences.filter((d) => d.owner === '#8653' && d.kind !== 'model').map((d) => d.id)
);

/** The exact gate corpus ids whose model #8653's closer fix changes. */
export const D8653_MODEL_IDS: ReadonlySet<string> = new Set(
  divergences.filter((d) => d.owner === '#8653' && d.kind === 'model').map((d) => d.id)
);

/** The exact gate corpus ids whose Chevrotain token stream the balanced-data rules change. */
export const D8653_LEXER_IDS: ReadonlySet<string> = new Set([
  'eventmodeling-cases/inline-greedy',
  'eventmodeling-cases/inline-dquote-greedy',
  'eventmodeling-cases/inline-quote-run',
  'eventmodeling-cases/inline-line-separator',
  'eventmodeling-cases/inline-paragraph-separator',
  'eventmodeling-cases/block-group-first',
  'eventmodeling-cases/block-closer-followed',
  'eventmodeling-cases/block-closer-indented',
  'eventmodeling-cases/block-line-separator',
  'eventmodeling-cases/inline-greedy (CRLF)',
  'eventmodeling-cases/inline-dquote-greedy (CRLF)',
  'eventmodeling-cases/inline-quote-run (CRLF)',
  'eventmodeling-cases/inline-line-separator (CRLF)',
  'eventmodeling-cases/inline-paragraph-separator (CRLF)',
  'eventmodeling-cases/block-group-first (CRLF)',
  'eventmodeling-cases/block-closer-followed (CRLF)',
  'eventmodeling-cases/block-closer-indented (CRLF)',
  'eventmodeling-cases/block-line-separator (CRLF)',
  'eventmodeling-cases/inline-greedy (commented)',
  'eventmodeling-cases/inline-dquote-greedy (commented)',
  'eventmodeling-cases/inline-quote-run (commented)',
  'eventmodeling-cases/inline-line-separator (commented)',
  'eventmodeling-cases/inline-paragraph-separator (commented)',
  'eventmodeling-cases/block-closer-followed (commented)',
  'eventmodeling-cases/block-closer-indented (commented)',
  'eventmodeling-cases/block-line-separator (commented)',
  'eventmodeling-cases/ls-acc-descr-block (commented)',
]);

/** The grammar with 2.0.1's two data terminal regexes, for explaining generated-sentence diffs. */
let oldDataLexer: ModeLexer | undefined;
function lexerBefore8653(): ModeLexer {
  if (!oldDataLexer) {
    const source = readFileSync(EVENTMODELING_GRAMMAR_PATH, 'utf8')
      .replace(
        /^DATA_INLINE\s+\/.*\/\s+:string ;$/m,
        `DATA_INLINE /\\{(.*)\\}|"(.*)"|'(.*)'/ :string ;`
      )
      .replace(
        /^DATA_BLOCK\s+\/.*\/\s+:string ;$/m,
        'DATA_BLOCK /\\{[\\t ]*\\r?\\n(?:[\\S\\s]*?\\r?\\n)?\\}(?:\\r?\\n|(?!\\S))/ :string ;'
      );
    oldDataLexer = buildLexer(parseGrammar(source));
  }
  return oldDataLexer;
}

const key = (tokens: readonly LexToken[], error: number | undefined): string =>
  JSON.stringify([tokens.map((t) => [t.name, t.text]), error]);

/** Whether #8653's data terminals make the sentence lex differently from 2.0.1. */
function lexesBefore8653(text: string): boolean {
  const input = eventModelingLexerInput(text);
  const before = lexerBefore8653().lex(input.text);
  const now = grammarTokens(text);
  return key(before.tokens, before.error) !== key(now.tokens, now.error);
}

const KIND = new Set([
  'UI',
  'PCR',
  'PROCESSOR',
  'CMD',
  'COMMAND',
  'RMO',
  'READMODEL',
  'EVT',
  'EVENT',
]);
const STATEMENT = new Set([
  'TF',
  'TIMEFRAME',
  'RF',
  'RESETFRAME',
  'ENTITY',
  'DATA',
  'NOTE',
  'GWT',
  'TITLE',
  'ACC_TITLE',
  'ACC_DESCR',
  'EOF',
]);
const DATA = new Set(['DATA_INLINE', 'DATA_BLOCK']);

const nameAt = (tokens: readonly LexToken[], i: number): string => tokens[i]?.name ?? '';

/** Whether a step at `j` uses a qualified name or payload, both added by #8653. */
function stepAddedBy8653(tokens: readonly LexToken[], j: number): boolean {
  if (!KIND.has(nameAt(tokens, j)) || nameAt(tokens, j + 1) !== 'ID') return false;
  const after = nameAt(tokens, j + 2);
  return after === 'DOT' || after === 'BACKTICK' || DATA.has(after);
}

/** Whether the `gwt` starting at `i` uses a label or an added step form. */
function gwtBodyAddedBy8653(tokens: readonly LexToken[], i: number): boolean {
  if (nameAt(tokens, i + 1) === 'FRAME_ID' && nameAt(tokens, i + 2) === 'DATA_INLINE') return true;
  for (let j = i + 1; j < tokens.length && !STATEMENT.has(nameAt(tokens, j)); j++)
    if (stepAddedBy8653(tokens, j)) return true;
  return false;
}

/** Whether the sentence's token stream uses a `gwt` form 2.0.1's grammar did not have. */
function gwtAddedBy8653(text: string): boolean {
  const tokens = grammarTokens(text).tokens.filter((t) => !HIDDEN.has(t.name));
  return tokens.some((t, i) => t.name === 'GWT' && gwtBodyAddedBy8653(tokens, i));
}

/**
 * Whether #8653 explains why mermaid\@12 (2.0.1) disagrees on a generated sentence: its data
 * text lexes differently, or the sentence uses the added `gwt` label, qualified step or step
 * payload forms.
 */
export function pr8653Sentence(text: string): boolean {
  return lexesBefore8653(text) || gwtAddedBy8653(text);
}
