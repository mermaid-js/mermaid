import { join } from 'node:path';
import { parseOrgChart } from '@mermaid-js/diagram-orgchart/testing';
import { astOf, buildParser } from '@mermaid-js/gen-grammar';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../corpus.ts';
import { loadGrammar } from '../grammar-file.ts';

const grammar = loadGrammar(join(REPO_ROOT, 'packages/diagram-orgchart/grammar/orgchart.ebnf'));
const reference = buildParser(grammar.grammar);

describe('orgchart grammar', () => {
  const lineEndings = ['orgchart', 'orgchart-beta'].flatMap((header) =>
    ['\n', '\r\n', '\r'].flatMap((newline) =>
      ['', ' %% header comment'].map((comment) =>
        [`${header}${comment}`, '  CEO', '    staff Advisor', '    Engineer', ''].join(newline)
      )
    )
  );

  it.each([
    'orgchart-beta\n  CEO\n    staff Advisor\n    Engineer',
    'orgchart-beta %% comment\n  ceo[CEO %% founder]\n    "R&D %% Labs"',
    'orgchart-beta\naccDescr {\n  Team\n}\n  CEO',
    'orgchart\n  CEO\n    orgchart\n    staff orgchart',
    'orgchart-beta\n  CEO\n    orgchart %% node comment',
    'orgchart\n  CEO\n    staff orgchart-beta %% comment\n    Engineer',
    'orgchart-beta\n  CEO\n    staff title Leadership\n    staff accTitle: Advisor\n    staff staff Advisor',
    'orgchart\ntitle \t\n  CEO',
    '%% introduction\norgchart %% header comment\ntitle Team\naccTitle: Team\naccDescr: A team\n%% node comment\n  orgchart',
    ...lineEndings,
  ])('agrees with the parser on statement ranges: %s', (source) => {
    const lexed = grammar.lexer.lex(source);
    expect(lexed.error).toBeUndefined();
    const tokens = lexed.tokens.filter((token) => token.name !== 'COMMENT');
    const tree = reference.parse(tokens.map((token) => token.name));
    expect(tree).toBeDefined();
    if (!tree) throw new Error('Grammar rejected the chart.');
    const shape = astOf(tree).map((node) => ({
      type: node.type,
      text: source.slice(tokens[node.start]!.start, tokens[node.end - 1]!.end).trim(),
    }));
    const parsed = parseOrgChart(source);
    expect(parsed.diagnostics).toEqual([]);
    expect(
      parsed.ast.children
        .filter((node) => node.type !== 'Header')
        .map((node) => ({
          type: node.type,
          text: source.slice(node.range.start, node.range.end).trim(),
        }))
    ).toEqual(shape);
  });

  it('rejects a repeated orgchart-beta header', () => {
    const source = 'orgchart\n  CEO\norgchart-beta';
    const tokens = grammar.lexer.lex(source).tokens;
    expect(reference.parse(tokens.map((token) => token.name))).toBeUndefined();
    expect(parseOrgChart(source).diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      'ORGCHART_HEADER'
    );
  });
});
