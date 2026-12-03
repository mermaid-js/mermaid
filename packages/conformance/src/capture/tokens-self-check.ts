/**
 * The `tokens` capturer's self-check (T2 #1608): the cases that tested the live lexer oracles
 * (`langium-lexer.spec.ts`, `jison/oracle.spec.ts`, the usecase oracle's own case and the rule
 * numbers the flowchart and requirement gates replace) run against them before the capture
 * command writes a line, and the command stops if one fails. They need v12, so no spec runs
 * them. They go with the command at 13.0 (#1619).
 */
import { deepStrictEqual, ok, strictEqual } from 'node:assert/strict';
import { join, sep } from 'node:path';
import { D621_RULES, LINK_ID_RULE } from '../flowchart/d621.ts';
import { LEXICAL_ERROR, loadJisonLexerOracle } from '../jison/oracle.ts';
import { langiumParserVersions, loadLangiumLexerOracle } from '../langium-lexer.ts';
import { D431_RULES, D432_RULES, DIRECTIONS } from '../requirement/corpus.ts';
import { loadUsecaseLexerOracle } from '../usecase/lexer-oracle.ts';

interface MermaidV12 {
  mermaidAPI: {
    getDiagramFromText(
      text: string
    ): Promise<{ parser: { parser: { lexer: { rules: RegExp[] } } } }>;
  };
}

/** v12's compiled jison lexer rules for the type `probe` is a source of. */
async function v12Rules(probe: string): Promise<RegExp[]> {
  const mermaid = ((await import('mermaid-v12')) as unknown as { default: MermaidV12 }).default;
  return (await mermaid.mermaidAPI.getDiagramFromText(probe)).parser.parser.lexer.rules;
}

/** The Langium lexer oracle (D213, D220), and the `@mermaid-js/parser` it runs. */
async function checkLangium(): Promise<void> {
  // It pins the @mermaid-js/parser that mermaid@12.2.0 resolves, exactly: one package.
  const { alias, v12 } = langiumParserVersions();
  strictEqual(alias.specifier, `npm:@mermaid-js/parser@${v12.version}`);
  strictEqual(alias.version, v12.version);
  strictEqual(alias.dir, v12.dir);

  const oracle = await loadLangiumLexerOracle('pie');
  // It lexes the text v12 parsed: comment lines cut, CRLF as LF, entities encoded.
  const lexed = await oracle.lex('%% c\r\npie title a #quot; %% t\r\n  "x": 1');
  strictEqual(lexed?.input, 'pie title a ﬂ°quot¶ß %% t\n  "x": 1\n');
  deepStrictEqual(lexed.tokens, [
    ['pie', 'pie'],
    ['TITLE', ' title a ﬂ°quot¶ß '],
    ['NEWLINE', '\n'],
    ['STRING', '"x"'],
    [':', ':'],
    ['NUMBER_PIE', '1'],
    // v12's appended `\n`, clipped.
    ['NEWLINE', ''],
  ]);
  deepStrictEqual(lexed.hidden, [['SINGLE_LINE_COMMENT', '%% t']]);
  strictEqual(lexed.errorAt, undefined);
  // It stops both lists at the first lexer error.
  deepStrictEqual(oracle.lexText('pie\n"a": 12. %% x\n"b": 1'), {
    input: 'pie\n"a": 12. %% x\n"b": 1',
    tokens: [
      ['pie', 'pie'],
      ['NEWLINE', '\n'],
      ['STRING', '"a"'],
      [':', ':'],
      ['NUMBER_PIE', '1'],
    ],
    hidden: [],
    errorAt: 10,
  });
  // It gives undefined for a source v12 does not parse as the type.
  strictEqual(await oracle.lex('flowchart LR\n  A'), undefined);
}

/** The jison lexer oracle (D212). */
async function checkJison(): Promise<void> {
  const oracle = await loadJisonLexerOracle('flowchart');
  // It takes the appended line break off the token that matched it.
  strictEqual(await oracle.lexedText('flowchart LR\nA'), 'flowchart LR\nA\n');
  deepStrictEqual(await oracle.tokens('flowchart LR\nA'), [
    ['GRAPH', 'flowchart'],
    ['DIR', ' LR'],
    ['NEWLINE', '\n'],
    ['NODE_STRING', 'A'],
    ['NEWLINE', ''],
    ['EOF', ''],
  ]);
  // It clips nothing when a skipped blank run swallowed the appended line break: `"click"[\s]+`
  // matches `\n\n` and returns no token, so the line break after `A` keeps its image.
  deepStrictEqual((await oracle.tokens('flowchart LR\nA\nclick\n'))?.slice(2), [
    ['NEWLINE', '\n'],
    ['NODE_STRING', 'A'],
    ['NEWLINE', '\n'],
    ['CLICK', ''],
  ]);
  // It keeps the appended line break when asked to.
  deepStrictEqual((await oracle.tokens('flowchart LR\nA', { keepAppendedNewline: true }))?.at(-2), [
    'NEWLINE',
    '\n',
  ]);
  // It ends the stream at a lexical error: no flowchart rule matches `§` outside a label.
  deepStrictEqual((await oracle.tokens('flowchart LR\nA§'))?.slice(-2), [
    ['NODE_STRING', 'A'],
    [LEXICAL_ERROR, ''],
  ]);
  strictEqual(oracle.LEXICAL_ERROR, LEXICAL_ERROR);
  // It returns undefined when v12 never ran that type's lexer.
  const classLexer = await loadJisonLexerOracle('class');
  strictEqual(await classLexer.tokens('erDiagram\nA'), undefined);
  strictEqual(await classLexer.lexedText('erDiagram\nA'), undefined);
  // sankey's text is the one after its prepareTextForParsing: front matter, comment lines and
  // outer blanks gone, blank lines collapsed, no `\n` appended.
  const sankey = await loadJisonLexerOracle('sankey');
  strictEqual(
    await sankey.lexedText('---\ntitle: T\n---\nsankey\n\n a,b,1 \n%% c\n\nb,c,2\n'),
    'sankey\n a,b,1 \nb,c,2'
  );
}

/** The rules the decided streams replace are the rules the decisions name. */
async function checkReplacedRules(): Promise<void> {
  // D621: flowchart's LINK_ID, and only it.
  const flow = await v12Rules('flowchart TD\n');
  strictEqual(flow.length, 122);
  strictEqual(flow[LINK_ID_RULE]?.source, String.raw`^(?:[^\s\"]+@(?=[^\{\"]))`);
  deepStrictEqual(Object.keys(D621_RULES), [String(LINK_ID_RULE)]);
  // D431 and D432: requirement's blank run and its four direction rules.
  const requirement = await v12Rules('requirementDiagram\n');
  strictEqual(requirement.length, 71);
  strictEqual(requirement[13]?.source, String.raw`^(?:\s+)`);
  deepStrictEqual(
    [8, 9, 10, 11].map((k) => requirement[k]?.source),
    DIRECTIONS.map((d) => String.raw`^(?:.*direction\s+${d}[^\n]*)`)
  );
  deepStrictEqual(Object.keys(D431_RULES), ['13']);
  deepStrictEqual(Object.keys(D432_RULES), ['8', '9', '10', '11']);
}

/** The usecase lexer oracle (D324): v12's core build, and chevrotain from its package. */
async function checkUsecase(): Promise<void> {
  const oracle = await loadUsecaseLexerOracle();
  ok(oracle.entry.endsWith(join('mermaid', 'dist', 'mermaid.core.mjs')), oracle.entry);
  ok(oracle.entry.includes(`mermaid@12.2.0${sep}`), oracle.entry);
  ok(oracle.chevrotain.includes(`${sep}chevrotain@`), oracle.chevrotain);
  // The text v12 lexed: preprocessed, entities encoded, `\n` appended.
  strictEqual(await oracle.input('usecase-beta\r\n%% c\nA[#amp;]'), 'usecase-beta\nA[ﬂ°amp¶ß]\n');
  strictEqual(await oracle.input('flowchart LR\nA'), undefined);
  // v12's own lexer spec, raw text.
  deepStrictEqual(oracle.lexText('1.5 1mg').tokens, [
    ['NUMBER', '1.5'],
    ['IDENTIFIER', '1mg'],
  ]);
}

/** Run every case; throws on the first that fails. */
export async function checkLexerOracles(): Promise<void> {
  await checkLangium();
  await checkJison();
  await checkReplacedRules();
  await checkUsecase();
}
