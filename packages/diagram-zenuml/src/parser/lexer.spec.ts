import { Kind } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { detectZenuml, T, zenumlTokens } from './index.ts';

function kindsAndTexts(src: string): [number, string][] {
  return zenumlTokens(src).map((tok) => [tok.kind, src.slice(tok.range.start, tok.range.end)]);
}

describe('detectZenuml', () => {
  it('detects zenuml diagrams with leading whitespace, comments and front matter', () => {
    expect(detectZenuml('zenuml\n  A->B: hi')).toBe(true);
    expect(detectZenuml('  \n  zenuml\n  A.foo()')).toBe(true);
    expect(detectZenuml('---\ntitle: Demo\n---\nzenuml\n  A->B: hi')).toBe(true);
    expect(detectZenuml('%% comment\nzenuml\n  A->B: hi')).toBe(true);
    expect(detectZenuml('%%{init: {}}%%\nzenuml\n  A->B: hi')).toBe(true);
  });

  it('does not match other diagram headers or words prefixed with zenuml', () => {
    expect(detectZenuml('sequenceDiagram\n  A->>B: hi')).toBe(false);
    expect(detectZenuml('zenuml2\n  A->B: hi')).toBe(false);
    expect(detectZenuml('zenuml-extra\n  A->B: hi')).toBe(false);
    expect(detectZenuml('')).toBe(false);
  });
});

describe('zenumlTokens (lexer)', () => {
  it('lexes header, title, async message with URL and special chars', () => {
    const src = [
      'zenuml',
      '  title SPA Auth',
      '  Auth0->Browser: 4. redirect to ${YOUR_CALLBACK_URL}/#id_token=e68...',
    ].join('\n');
    const tokens = kindsAndTexts(src).filter(([k]) => k !== Kind.Newline);
    expect(tokens).toEqual([
      [T.Header, 'zenuml'],
      [T.Title, 'title'],
      [T.TitleText, 'SPA Auth'],
      [T.Ident, 'Auth0'],
      [T.Arrow, '->'],
      [T.Ident, 'Browser'],
      [T.Colon, ':'],
      [T.AsyncText, '4. redirect to ${YOUR_CALLBACK_URL}/#id_token=e68...'],
    ]);
  });

  it('distinguishes title lines from title used as an identifier', () => {
    const call = kindsAndTexts('zenuml\n  title.show()').filter(([k]) => k !== Kind.Newline);
    expect(call[1]).toEqual([T.Ident, 'title']);
    expect(call[2]).toEqual([T.Dot, '.']);

    const assign = kindsAndTexts('zenuml\n  title = A.get()').filter(([k]) => k !== Kind.Newline);
    expect(assign[1]).toEqual([T.Ident, 'title']);
    expect(assign[2]).toEqual([T.Equals, '=']);

    const arrow = kindsAndTexts('zenuml\n  title -> B: hi').filter(([k]) => k !== Kind.Newline);
    expect(arrow[1]).toEqual([T.Ident, 'title']);
    expect(arrow[2]).toEqual([T.Arrow, '->']);
  });

  it('distinguishes line-start dividers from == inside parentheses', () => {
    const src = 'zenuml\n  == Phase 1 ==\n  if (a == b) {\n    A.go()\n  }';
    const tokens = kindsAndTexts(src).filter(([k]) => k !== Kind.Newline);
    expect(tokens).toContainEqual([T.Divider, '== Phase 1 ==']);
    expect(tokens).toContainEqual([T.Op, '==']);
  });

  it('handles colons inside parentheses without entering async-message mode', () => {
    const src = 'zenuml\n  for (Item x : items) {\n    A.run(x)\n  }';
    const tokens = kindsAndTexts(src).filter(([k]) => k !== Kind.Newline);
    expect(tokens).toEqual([
      [T.Header, 'zenuml'],
      [T.For, 'for'],
      [T.LParen, '('],
      [T.Ident, 'Item'],
      [T.Ident, 'x'],
      [T.Colon, ':'],
      [T.Ident, 'items'],
      [T.RParen, ')'],
      [T.LBrace, '{'],
      [T.Ident, 'A'],
      [T.Dot, '.'],
      [T.Ident, 'run'],
      [T.LParen, '('],
      [T.Ident, 'x'],
      [T.RParen, ')'],
      [T.RBrace, '}'],
    ]);
  });

  it('lexes annotators, stereotypes, colors, wrappers, return arrows and digit-leading idents', () => {
    const src = [
      'zenuml',
      '  @startuml',
      '  @Actor <<external>> 2FA as "Two Factor" #E0F7FA',
      '  2FA-->Auth: ok',
      '  @enduml',
    ].join('\n');
    const tokens = kindsAndTexts(src).filter(([k]) => k !== Kind.Newline);
    expect(tokens).toEqual([
      [T.Header, 'zenuml'],
      [T.Wrapper, '@startuml'],
      [T.Annotator, '@Actor'],
      [T.Stereotype, '<<external>>'],
      [T.Ident, '2FA'],
      [T.As, 'as'],
      [T.String, '"Two Factor"'],
      [T.Color, '#E0F7FA'],
      [T.Ident, '2FA'],
      [T.ReturnArrow, '-->'],
      [T.Ident, 'Auth'],
      [T.Colon, ':'],
      [T.AsyncText, 'ok'],
      [T.Wrapper, '@enduml'],
    ]);
  });

  it('lexes comments, directives, block comments and Unicode identifiers', () => {
    const src = [
      'zenuml',
      '  %% mermaid comment',
      '  /* block\n     comment */',
      '  // zenuml comment',
      '  ユーザー->サーバー: こんにちは',
    ].join('\n');
    const tokens = kindsAndTexts(src).filter(([k]) => k !== Kind.Newline);
    expect(tokens).toContainEqual([Kind.Comment, '%% mermaid comment']);
    expect(tokens).toContainEqual([Kind.Comment, '/* block\n     comment */']);
    expect(tokens).toContainEqual([T.ZenComment, '// zenuml comment']);
    expect(tokens).toContainEqual([T.Ident, 'ユーザー']);
    expect(tokens).toContainEqual([T.Ident, 'サーバー']);
    expect(tokens).toContainEqual([T.AsyncText, 'こんにちは']);
  });

  it('lexes empty strings and escaped strings linearly without runaway', () => {
    const src = 'zenuml\n  A.call("", "say \\"hi\\"", "a""b")';
    const strings = kindsAndTexts(src).filter(([k]) => k === T.String);
    expect(strings).toEqual([
      [T.String, '""'],
      [T.String, '"say \\"hi\\""'],
      [T.String, '"a""b"'],
    ]);
  });
});
