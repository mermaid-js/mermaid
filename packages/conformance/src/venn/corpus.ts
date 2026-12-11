// cspell:words dedented
/**
 * The venn corpora: the e2e fixtures and harvested v12 spec and syntax-page strings, the cases
 * file, and the lexer gate's set, which adds generated variants of
 * every source. Diagrams go in as `.mmd` fixtures under `e2e/diagrams/venn/`; text that only
 * matters to the lexer or the parser (rejections, comment forms, CRs) goes in
 * `corpus/venn-cases.json`.
 */
import { JISON_NAMES, VennTokenKind } from '@mermaid-js/diagram-venn/testing';
import { corpusJson, fixturesAndSpecs } from '../corpus.ts';
import {
  body,
  crlf,
  DIRECTIVE,
  gateVariants,
  midLineDirective,
  tabs,
  withVariants,
} from '../gate-variants.ts';
import type { Variant } from '../gate-variants.ts';
import { commented } from '../sequence/corpus.ts';
import { crCut } from '../timeline/corpus.ts';
import type { CorpusItem } from '../types.ts';

/**
 * Every indent removed: an indented `text` is then a plain `text` statement, which v12 parses
 * differently (or rejects), so the lexer's line-start rules see the other branch.
 */
export const dedented = (src: string): string => body(src, (b) => b.replaceAll(/^[ \t]+/gm, ''));

/** The cases (`corpus/venn-cases.json`): each corpus gap, quirk and rejection v12 has. */
export const vennCases = (): CorpusItem[] => corpusJson('venn-cases.json');

/** The venn corpus: the e2e fixtures and the v12 spec and syntax-page strings. */
export const vennCorpus = (): Promise<CorpusItem[]> => fixturesAndSpecs('venn');

/** The generated variants of each gate source, by id suffix. */
export const VARIANTS: readonly Variant[] = [
  ['commented', commented],
  ['CR cut', (src: string): string => crCut(src, '%% c')],
  ['CR cut by a directive', (src: string): string => crCut(src, DIRECTIVE)],
  ['CRLF', crlf],
  ['tabs', tabs],
  ['dedented', dedented],
  ['mid-line directive', midLineDirective(/^\s*venn-beta/)],
];

/**
 * The e2e fixtures, the v12 spec strings and the cases, and each of them in every variant of
 * {@link VARIANTS} that changes it.
 */
export async function vennGateCorpus(): Promise<CorpusItem[]> {
  return withVariants([...(await vennCorpus()), ...vennCases()], VARIANTS);
}

/**
 * The cases with an unclosed `%%{` directive. Core reads one as v12's directive regex did
 * (D884), so the gates compare them like any other source.
 */
export const UNCLOSED = 'venn-cases/unclosed-directive-';

/**
 * The lexer gate's set without the unclosed directives (and their variants): the sources the
 * sentence model is learnt from. v12 cut the text after an unclosed directive (D884), so it is
 * not venn token text, and the captured sentences stay as they were.
 */
export async function vennSentenceCorpus(): Promise<CorpusItem[]> {
  return (await vennGateCorpus()).filter((item) => !item.id.startsWith(UNCLOSED));
}

/**
 * The gate's generated variants for the parity suite (the e2e fixtures, spec strings and cases
 * themselves are in the suite's dirs and files), ids prefixed `venn-gate/`.
 */
export async function vennParityCorpus(): Promise<CorpusItem[]> {
  const listed = [...(await vennCorpus()), ...vennCases()];
  return gateVariants(await vennGateCorpus(), listed, 'venn');
}

/**
 * Names no message may hold (R-ERR-5): v12's jison terminals (with `_` or all capitals), v13's
 * compound kind names (`IndentText`, `HexColor`, …), and the compound rule names of v12's
 * `venn.jison` and `grammar/venn.ebnf` (`statement`, `document`, `line` and `value` are plain
 * words, and `set` and the other keywords are Mermaid syntax).
 */
export const INTERNAL_NAMES = new RegExp(
  `\\b(?:${[
    ...Object.values(JISON_NAMES).filter((n) => /_|^[A-Z]{2,}$/.test(n)),
    ...Object.keys(VennTokenKind).filter((n) => /^[A-Z][a-z]+[A-Z]/.test(n)),
    'optNewlines',
    'identifierList',
    'indentedTextTail',
    'stylesOpt',
    'styleField',
    'styleValue',
    'valueTokens',
    'valueToken',
    'IndentedText',
    'textId',
  ].join('|')})\\b`
);

/**
 * A message without the author's own text it quotes (what was found, a bad character, the
 * statements and text nodes a warning names), which may hold any word.
 */
export const withoutQuotes = (message: string): string =>
  message
    .replaceAll(/got `[\s\S]*?`/g, 'got `…`')
    .replaceAll(/character `[\s\S]*?`/g, 'character `…`')
    .replaceAll(/`[^`]*` at line/g, '`…` at line')
    .replaceAll(/text node `[^`]*`/g, 'text node `…`')
    .replaceAll(/identifier: [^.]*\./g, 'identifier: ….')
    .replaceAll(/as in `set [^`]*`/g, 'as in `set …`');
