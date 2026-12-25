// #362, D609: a `state` line with several words gives one warning for the line. v12's lexer
// reads each word as its own `state X`, and v13 draws the same; only the warnings change.
import { describe, expect, it } from 'vitest';
import { parseState } from '../testing.ts';

const lines = (...body: string[]) => ['stateDiagram-v2', ...body].join('\n') + '\n';

/** Each warning as `code: source text it covers`. */
function warnings(src: string): string[] {
  return parseState(src)
    .diagnostics.filter((d) => d.severity === 'warning')
    .map((d) => `${d.code}: ${src.slice(d.range.start, d.range.end)}`);
}

const messages = (src: string) =>
  parseState(src)
    .diagnostics.filter((d) => d.code === 'STATE_NOT_DRAWN')
    .map((d) => d.message);

const drawn = (src: string) => parseState(src).model.states.map((s) => s.id);

describe('a `state` line with several words (#362)', () => {
  const sample = lines(
    ' [*] --> State1',
    ' State1 --> State2',
    ' state State1: Description 1',
    ' state State2: Description 2',
    ' State2 --> [*]'
  );

  it('gives one warning per line for the issue sample, naming State1 and State2', () => {
    expect(warnings(sample)).toEqual([
      'STATE_NOT_DRAWN: state State1: Description 1',
      'STATE_NOT_DRAWN: state State2: Description 2',
    ]);
    expect(messages(sample)).toEqual([
      '`state State1: Description 1` is not read: `state` takes no description, so the text after `:` is not drawn (v12 ignores it too). Write `State1 : Description 1`, without `state`.',
      '`state State2: Description 2` is not read: `state` takes no description, so the text after `:` is not drawn (v12 ignores it too). Write `State2 : Description 2`, without `state`.',
    ]);
  });

  it('draws what v12 draws: the states, without the text', () => {
    expect(drawn(sample)).toEqual(['root_start', 'State1', 'State2', 'root_end']);
    expect(parseState(sample).model.states.map((s) => s.descriptions)).toEqual([[], [], [], []]);
  });

  it('names the state without the colon as a symbol, so a rename keeps the colon', () => {
    const r = parseState(sample);
    const at = sample.indexOf('state State1:') + 'state '.length;
    const symbol = r.symbols.find((s) => s.range.start === at);
    expect(symbol && [symbol.name, sample.slice(symbol.range.start, symbol.range.end)]).toEqual([
      'State1',
      'State1',
    ]);
  });

  it('reads `state X : text`, with a blank before the colon, the same way', () => {
    expect(messages(lines('  A --> B', '  state A : go'))).toEqual([
      '`state A : go` is not read: `state` takes no description, so the text after `:` is not drawn (v12 ignores it too). Write `A : go`, without `state`.',
    ]);
  });

  it('gives one warning for `state A B`, naming A', () => {
    const src = lines('  state A B');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state A B']);
    expect(messages(src)).toEqual([
      '`state A B` declares nothing: v12 reads each word after `state` as a `state X` line of its own, and those draw nothing. Write one state per line, and mention it in a transition or give it a description, e.g. `A : text`.',
    ]);
    expect(drawn(src)).toEqual([]);
  });

  it('still gives one warning when a word of the line is drawn elsewhere', () => {
    const src = lines('  A --> C', '  state A B');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state A B']);
    expect(drawn(src)).toEqual(['A', 'C']);
    expect(warnings(lines('  A --> B', '  state A B'))).toEqual(['STATE_NOT_DRAWN: state A B']);
  });

  it('gives one warning for `state X: text` inside a composite', () => {
    const src = lines('  state Outer {', '    [*] --> X', '    state X: inside', '  }');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state X: inside']);
    expect(messages(src)[0]).toContain('Write `X : inside`, without `state`.');
    expect(drawn(src)).toEqual(['Outer', 'Outer_start', 'X']);
  });

  it('keeps one warning per line for consecutive `state` lines', () => {
    expect(warnings(lines('  state A', '  state B C'))).toEqual([
      'STATE_NOT_DRAWN: state A',
      'STATE_NOT_DRAWN: state B C',
    ]);
  });
});

// mermaid-js/mermaid#4061: when a `{` follows the line, v12 gives the block to the line's last
// word, a composite of its own, and leaves the first word out of it. v13 draws the same; the
// warning says so.
describe('a `state` line with several words before a `{` (mermaid-js/mermaid#4061)', () => {
  /** The composites drawn, each as `id [label lines] > its children`. */
  const composites = (src: string) => {
    const { states } = parseState(src).model;
    return states
      .filter((s) => s.kind === 'composite')
      .map((c) => {
        const kids = states.filter((s) => s.parent === c.id).map((s) => s.id);
        return `${c.id} [${c.descriptions.join('|')}] > ${kids.join(' ')}`;
      });
  };

  it('names the composite v12 draws for the issue sample, `{` on the next line', () => {
    const src = lines(
      'state s4 : Filling',
      '{',
      'p29 : Upload',
      '}',
      '[*] --> s4 : Inicial',
      's4 --> s5 : Upload'
    );
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state s4 : Filling']);
    expect(messages(src)).toEqual([
      '`state s4 : Filling` does not label `s4`: v12 reads `Filling` as the name of a composite state, so the block belongs to `Filling`, not to `s4` (v13 reads it the same way). Write `state "Filling" as s4 {` to show `Filling` on composite state `s4`.',
    ]);
    expect(composites(src)).toEqual(['Filling [] > p29']);
    expect(drawn(src)).toContain('s4');
  });

  it('says the same with the `{` on the line, after `s4:`, after a comment and with CRLF', () => {
    const want = ['STATE_NOT_DRAWN: state s4 : Filling'];
    expect(warnings(lines('state s4 : Filling {', 'p --> q', '}'))).toEqual(want);
    expect(warnings(lines('state s4 : Filling', '%% note', '{', 'p --> q', '}'))).toEqual(want);
    const crlf = lines('state s4 : Filling', '{', 'p --> q', '}').replaceAll('\n', '\r\n');
    expect(warnings(crlf)).toEqual(want);
    const tight = lines('state s4: Filling {', 'p --> q', '}');
    expect(warnings(tight)).toEqual(['STATE_NOT_DRAWN: state s4: Filling']);
    expect(messages(tight)[0]).toContain('Write `state "Filling" as s4 {`');
  });

  it('says the same inside a composite', () => {
    const src = lines('state Outer {', '  state s4 : Filling {', '    p --> q', '  }', '}');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state s4 : Filling']);
    expect(composites(src)).toEqual(['Outer [] > Filling', 'Filling [] > p q']);
  });

  it.each([
    [
      'state s4 : Filling',
      'Write `state "Filling" as s4 {`',
      ['state "Filling" as s4 {'],
      'Filling',
    ],
    [
      'state s4 : Fill it',
      'Write `state "Fill it" as s4 {`',
      ['state "Fill it" as s4 {'],
      'Fill it',
    ],
    [
      'state s4 : a"b"',
      'Write `s4 : a"b"` on a line of its own, then `state s4 {`,',
      ['s4 : a"b"', 'state s4 {'],
      'a"b"',
    ],
  ])('for `%s {` suggests a form that labels composite state `s4`', (line, advice, fix, label) => {
    expect(messages(lines(line, '{', 'p --> q', '}'))[0]).toContain(
      `${advice} to show \`${label}\` on composite state \`s4\`.`
    );
    const fixed = lines(...fix, 'p --> q', '}');
    expect(warnings(fixed)).toEqual([]);
    expect(composites(fixed)).toEqual([`s4 [${label}] > p q`]);
  });

  it('suggests `state s4 {` for `state s4 :` with no text', () => {
    const src = lines('state s4 :', '{', 'p --> q', '}');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state s4 :']);
    expect(messages(src)[0]).toMatch(/block belongs to `:`, not to `s4`.*Write `state s4 \{`\.$/);
    expect(composites(src)).toEqual([': [] > p q']);
  });

  it('names the last word for `state A B` with `{` on the next line', () => {
    const src = lines('state A B', '{', 'x --> y', '}');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state A B']);
    expect(messages(src)).toEqual([
      '`state A B` does not open a block for `A`: v12 reads `B` as the name of a composite state, so the block belongs to `B`, not to `A` (v13 reads it the same way). Write one name before the `{`, such as `state A {`.',
    ]);
    expect(composites(src)).toEqual(['B [] > x y']);
  });

  it('asks for a name for `state : text {`, with no state before the colon', () => {
    // On one line, `Fill it {` is v12's multi-word state error; with the `{` below, it parses.
    const src = lines('state : Fill it', '{', 'p --> q', '}');
    expect(parseState(src).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state : Fill it']);
    expect(messages(src)).toEqual([
      '`state : Fill it` names no state before `:`: v12 reads `it` as the name of a composite state, which holds the block (v13 reads it the same way). Write `state "Fill it" as <id> {` to show `Fill it` on composite state `<id>`.',
    ]);
    expect(composites(src)).toEqual(['it [] > p q']);
  });

  it('quotes the words as written, entities included', () => {
    const src = lines('state s4 : Fill#59;ing', '{', 'p --> q', '}');
    expect(messages(src)[0]).toContain(
      'v12 reads `Fill#59;ing` as the name of a composite state, so the block belongs to `Fill#59;ing`, not to `s4`'
    );
  });

  it('keeps the plain message when the `{` opens a later `state` line', () => {
    const src = lines('state s4 : Filling', 'A --> B', 'state X {', 'p --> q', '}');
    expect(messages(src)[0]).toContain('is not read');
  });
});

describe('`state` lines that are not affected', () => {
  it('keeps the message for `state A` alone', () => {
    const src = lines('  state A');
    expect(warnings(src)).toEqual(['STATE_NOT_DRAWN: state A']);
    expect(messages(src)).toEqual([
      '`state A` on its own declares nothing, so `A` is not drawn: mention it in a transition or give it a description, e.g. `A : text`.',
    ]);
    expect(warnings(lines('  A --> B', '  state A'))).toEqual([]);
  });

  it('gives no warning for `state "long" as X`, `state X {`, `state X <<fork>>` or `X : text`', () => {
    expect(warnings(lines('  state "a long name" as X', '  X --> Y'))).toEqual([]);
    expect(warnings(lines('  state X {', '    A --> B', '  }'))).toEqual([]);
    expect(warnings(lines('  state F <<fork>>', '  [*] --> F', '  F --> A'))).toEqual([]);
    const described = lines('  X : some text', '  X --> Y');
    expect(warnings(described)).toEqual([]);
    expect(parseState(described).model.states.find((s) => s.id === 'X')?.descriptions).toEqual([
      'some text',
    ]);
  });
});
