---
description: 'How to write the tokenizer and parser for a Mermaid diagram type: tokens, the parser, the model, error reporting and tests.'
---

# Writing the tokenizer and parser for a diagram type

Every diagram type in Mermaid has a hand-written tokenizer and a hand-written recursive-descent parser. No parser generator runs at build time or at run time. This guide shows the pieces, the helpers that `@mermaid-js/core` provides for them, and how to write and test both for a small made-up syntax.

It is the parser step of [Adding a new diagram type](./new-diagram.md). Read that guide first for the package around the parser.

## The pieces

A tokenizer (also called a lexer) turns text into tokens. A parser turns tokens into a model. Both live in `packages/diagram-<type>/src/parser/`.

```mermaid
flowchart LR
  text["Diagram text"] --> pre["preprocess"]
  pre -- "bodyStart, directives" --> lexer["lexer.ts"]
  lexer -- "TokenStream" --> parser["parser.ts"]
  parser --> model["Model"]
  parser --> ast["AST, symbols, statement spans"]
  parser --> diag["Diagnostics"]
  model --> layout["Layout and renderer"]
  ast --> editor["Editor support"]
  diag --> editor
```

| Piece | File | What it is |
| --- | --- | --- |
| Token kinds | `src/parser/tokens.ts` | An `as const` object of numbers, one per kind of token. |
| Tokenizer | `src/parser/lexer.ts` | A function from the source text to a `TokenStream`. |
| AST types | `src/parser/ast.ts` | One interface per syntax node, each extending `AstNode`. |
| Parser | `src/parser/parser.ts` | A function from the source text to a `ParseResult`. It never throws. |
| Model | `src/model.ts` | Plain data that the layout and the renderer read. |
| Detection | `src/parser/detect.ts` | A function that says whether a text is this diagram type. |
| Grammar file | `grammar/<type>.ebnf` | The written definition of the syntax. Tools read it; the parser does not. |

The parser returns four things beside the model, all in the `ParseResult`:

- **Diagnostics.** Errors and warnings, each with a range in the source. A diagnostic is how a parser reports a problem. Nothing is thrown and nothing is logged.
- **The AST** (abstract syntax tree). One node per statement, each with a stable id and a source range. The renderer writes the id on the drawn element as `data-ast`, so an editor can map a shape back to its line.
- **Symbols.** Every place a user-chosen name occurs, marked as a definition or a reference. Editors use them for go to definition and rename.
- **Statement spans.** The range of each statement, nested for blocks. Editors use them for folding.

### What core provides

The helpers are exported from `@mermaid-js/core/parser-kit` ([`packages/core/src/parser-kit/index.ts`](../../core/src/parser-kit/index.ts)). They are building blocks. There is no grammar abstraction and no base class you must extend.

| Name | Use |
| --- | --- |
| `Kind`, `FIRST_DIAGRAM_KIND` | The token kinds every diagram shares (`EOF`, `Newline`, `Comment`, `Directive`, `Space`, `Error`) and the first number a diagram may use for its own. |
| `TokenWriter`, `TokenStream`, `tokenText` | Build a token stream, and read a token's text from it. Tokens are parallel number arrays, not objects. |
| `newlineAt`, `lineEnd`, `scanWhile`, `matchAt`, `execAt` | Scanner helpers. Each runs in time linear in the text it reads. |
| `isBlank`, `isDigit`, `isLetter`, `isWord`, `charTable`, `hasClass` | Character tests on char codes. |
| `COLON`, `PERCENT`, `LBRACE` and the other char-code constants | Named char codes. A lint rule forbids bare numbers in char-code comparisons. |
| `TokenCursor`, `ProbeCursor`, `kindSet`, `TRIVIA` | A read position over the tokens that skips trivia (comments, directives, kept blanks). |
| `ParseState` | Collects the diagnostics, symbols, statement spans and AST ids of one parse, and builds the `ParseResult`. |
| `Diagnostics`, `ExpectedTable` | Record errors and warnings, and turn token kinds into words a user understands. |
| `syncTo`, `skipTo`, `STOP` | Error recovery: skip to the next statement boundary. |
| `AstNode`, `AstIds`, `labelRanges`, `setLabel`, `trimmedRange` | The base type of an AST node (including `labelRange`, `labelTextRange`, `labelSource`), stable ids, and helpers to attach editable label spans. |
| `LineIndex`, `Range`, `Position` | Convert an offset to a line and column, and back. |
| `Probe`, `ProbeResult` | Record what the parser would accept at one offset. Completion in editors is built on it. |
| `LanguageFacet` | The type of the editor-support object a diagram package exports. |

`@mermaid-js/core/preprocess` exports `preprocess`, which finds the front matter and the `%%{…}%%` directives, and `diagramStart`. `@mermaid-js/core/limits` exports `checkLimit` and `checkDepth`.

`@mermaid-js/shared` holds parser code that several diagram types use. Its subpaths are listed in [`packages/shared/README.md`](../../shared/README.md). The walk-through below uses `@mermaid-js/shared/parser/preamble`, the shared start of a parse.

A complete small parser built only from the kit is in [`packages/core/src/parser-kit/tiny-grammar.spec.ts`](../../core/src/parser-kit/tiny-grammar.spec.ts). It is kept as the reference example and it is a test, so it always matches the current API.

## Write the tokenizer first

Write the tokenizer and its tests, and make the tests pass, before you write the first parser rule.

The reason is where a mistake shows up. A wrong token found while you test the tokenizer is easy to see: the test prints the list of tokens and one of them is wrong. The same wrong token found later shows up as a parse error in a rule that looks correct, far from its cause. The parser, the "expected" lists in error messages, completion and highlighting are all written in terms of token kinds, so a kind that changes late changes all of them.

Work in this order:

1. Write down the syntax in a grammar file, lexer section first.
2. Declare the token kinds.
3. Write the tokenizer for the common path, then statements, then strings and labels, then the unusual cases. Keep the tests green after each step.
4. Write the parser rules over the tested token stream.

## Walk-through: a tiny syntax

The example is a made-up diagram type called `tally`. It is not in the repository. The header is `tally`, and each line after it is a name, a colon and a whole number:

```
tally
  apples: 3
  pears: 5   %% a comment
```

### 1. The grammar file

The grammar file is `packages/diagram-tally/grammar/tally.ebnf`. It has a `@lexer` section with the token rules in priority order and a `@grammar` section with EBNF rules over the token names. The file format is described at the top of [`tools/gen-grammar/src/ebnf.ts`](../../../tools/gen-grammar/src/ebnf.ts).

```
(** Tally diagram syntax: the header `tally`, then one `name: count` entry per line. *)

@lexer

(** `tally`: starts a tally diagram. *)
HEADER      /tally(?![\w-])/     :keyword ;
(** The name of an entry. *)
NAME        /[A-Za-z]\w*/        :variable ;
COLON       /:/                  :punctuation ;
(** The count of an entry: a whole number. *)
NUMBER      /[0-9]+/             :number ;
NEWLINE     /\r\n|\n|\r/ ;
-           /[\t ]+/ ;
(** A `%%{…}%%` directive: skipped. *)
DIRECTIVE   /%%\{[\S\s]*?\}%%/   :meta ;
(** `%%` to the end of the line: a comment. *)
COMMENT     /%%[^\n\r]*/         :comment ;
(** The end of the text. *)
EOF         /$/ ;

@grammar

(** A diagram is the header, then entries, one per line. *)
tally = { NEWLINE } HEADER { NEWLINE | Entry NEWLINE } [ Entry ] EOF ;
(** `apples: 3`: an entry, its name and its count. *)
Entry @Entry = NAME COLON NUMBER ;
```

Three things to know about this file:

- The first rule that matches at the current position wins. Order the rules with that in mind: `HEADER` stands before `NAME` because `tally` also matches `NAME`.
- A rule named `-` matches text and emits no token. The word after the colon (`:keyword`, `:number`) is the highlighting category of the token.
- A `(** … *)` comment documents the rule after it. The text ends up in the syntax reference and in editor hover.

The file is the written definition of the syntax. The hand-written parser must accept and reject the same texts, and a test checks that (see [Testing](#testing-a-tokenizer-and-a-parser)).

### 2. Token kinds

Token kinds are plain numbers. Declare them in `src/parser/tokens.ts` as an `as const` object that starts at `FIRST_DIAGRAM_KIND`. TypeScript enums are not allowed in this code base.

```ts
import { FIRST_DIAGRAM_KIND } from '@mermaid-js/core/parser-kit';

const F = FIRST_DIAGRAM_KIND;

export const T = {
  /** The `tally` header. */
  Header: F,
  /** The name of an entry. */
  Name: F + 1,
  /** `:`, between a name and its count. */
  Colon: F + 2,
  /** A whole number. */
  Number: F + 3,
} as const;
```

The keys match the token names of the grammar file: `Header` is `HEADER`, and a kind called `ShowInfo` would be `SHOW_INFO`. A generator pairs them by name. Line breaks, comments, directives, unmatched text and the end of the text use the shared kinds in `Kind`.

### 3. The tokenizer

The tokenizer walks the text once and pushes tokens to a `TokenWriter`. A token is a kind, a start offset and an end offset. Offsets are UTF-16 offsets into the original source, front matter included. The source is never rewritten.

```ts
// src/parser/lexer.ts
import {
  COLON,
  isBlank,
  isDigit,
  isLetter,
  isWord,
  Kind,
  lineEnd,
  newlineAt,
  scanWhile,
  TokenWriter,
} from '@mermaid-js/core/parser-kit';
import type { Range, TokenStream } from '@mermaid-js/core/parser-kit';
import { T } from './tokens.ts';

/** Lex `src` from offset `from`. `directives` are the `%%{…}%%` ranges preprocess found. */
export function lex(src: string, from: number, directives: readonly Range[]): TokenStream {
  const directiveEnd = new Map(directives.map((d) => [d.start, d.end]));
  const w = new TokenWriter();
  let i = from;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    const nl = newlineAt(src, i);
    let end: number;
    if (nl > 0) {
      w.push(Kind.Newline, i, (end = i + nl));
    } else if (isBlank(c)) {
      end = scanWhile(src, i, isBlank);
    } else if (src.startsWith('%%', i)) {
      const directive = directiveEnd.get(i);
      end = directive ?? lineEnd(src, i);
      w.push(directive === undefined ? Kind.Comment : Kind.Directive, i, end);
    } else if (c === COLON) {
      w.push(T.Colon, i, (end = i + 1));
    } else if (isDigit(c)) {
      w.push(T.Number, i, (end = scanWhile(src, i, isDigit)));
    } else if (isLetter(c)) {
      end = scanWhile(src, i, isWord);
      w.push(src.slice(i, end) === 'tally' ? T.Header : T.Name, i, end);
    } else {
      w.push(Kind.Error, i, (end = i + 1));
    }
    i = end;
  }
  return w.finish(src);
}
```

Points to copy from it:

- **A line break is one token**, whether it is `\n`, `\r\n` or `\r`. `newlineAt` returns its length.
- **Comments and directives are tokens, not removed text.** They are trivia: the tokenizer emits them and the cursor skips them. Editors need them for highlighting.
- **Text that no rule matches is a `Kind.Error` token.** The tokenizer does not report it and does not stop. The parser reports it with a position.
- **`finish` appends the `EOF` token.** Every stream ends with exactly one.
- **The loop always moves forward.** Every branch sets `end` past `i`.

A syntax with strings or labels needs modes: inside a quoted string a `%%` is text, not a comment. Keep the mode as a local variable or a field of a lexer object created for the one call. See [`packages/diagram-json/src/parser/lexer.ts`](../../diagram-json/src/parser/lexer.ts) for a tokenizer with modes written this way, and declare the modes in the grammar file with `@modes`, `push(mode)` and `pop`.

For a regular expression in a tokenizer, use the sticky flag and `matchAt` or `execAt`, which match at one offset and never search ahead:

```ts
const ARROW = /-->/y;
const end = matchAt(ARROW, src, i); // the end offset, or -1
```

### 4. Test the tokenizer

Put a `lexer.spec.ts` beside the tokenizer. Compare the whole token list, as kind names and texts, so a failing test shows the tokens:

```ts
// src/parser/lexer.spec.ts
import { describe, expect, it } from 'vitest';
import { Kind, tokenText } from '@mermaid-js/core/parser-kit';
import { preprocess } from '@mermaid-js/core/preprocess';
import { lex } from './lexer.ts';
import { T } from './tokens.ts';

const NAMES = new Map<number, string>(
  [...Object.entries(Kind), ...Object.entries(T)].map(([name, kind]) => [kind, name] as const)
);

function tokens(src: string): [string, string][] {
  const pre = preprocess(src);
  const stream = lex(
    src,
    pre.bodyStart,
    pre.directives.map((d) => d.range)
  );
  const out: [string, string][] = [];
  for (let i = 0; i < stream.length; i++) {
    out.push([NAMES.get(stream.kind[i] ?? 0) ?? '?', tokenText(stream, i)]);
  }
  return out;
}

describe('tally lexer', () => {
  it('lexes an entry and a comment', () => {
    expect(tokens('tally\n  apples: 3 %% fruit\n')).toEqual([
      ['Header', 'tally'],
      ['Newline', '\n'],
      ['Name', 'apples'],
      ['Colon', ':'],
      ['Number', '3'],
      ['Comment', '%% fruit'],
      ['Newline', '\n'],
      ['EOF', ''],
    ]);
  });

  it('emits an Error token for text no rule matches, and carries on', () => {
    expect(tokens('tally\nx: 1 $').slice(-3)).toEqual([
      ['Number', '1'],
      ['Error', '$'],
      ['EOF', ''],
    ]);
  });
});
```

Cover at least: every token kind, CRLF line breaks, a comment after code, a directive, text no rule matches, the empty text, and text that ends in the middle of a token. Do this before step 5.

### 5. The model and the AST

The model is what the layout and the renderer read. It is plain, serialisable data: no class instances, no functions, no references back into the parser. It lives in `src/model.ts`. The AST node types live in `src/parser/ast.ts`. The example shows both together.

```ts
// src/model.ts
export interface TallyEntry {
  readonly name: string;
  readonly count: number;
  /** The AST id of the entry, written as `data-ast` by the renderer. */
  readonly ast: string;
}

export interface TallyModel {
  /** The front-matter `title`, when there is one. */
  readonly title?: string;
  readonly entries: readonly TallyEntry[];
}

// src/parser/ast.ts
import type { AstNode } from '@mermaid-js/core/parser-kit';

export interface TallyEntryNode extends AstNode<'Entry'> {
  name: string;
  count: number;
}

export interface TallyDocument extends AstNode<'Document'> {
  children: TallyEntryNode[];
}
```

Every AST node has an `id`, a `type` and a `range`. Ids come from `ParseState.ids` (`AstIds`) and are built from the user's own names, not from offsets: `n:apples` for a named element, `st:3` for the third unnamed statement of a kind. An id built this way stays the same when the user edits another line.

### 6. The parser

The parser is a function from the text to a `ParseResult`. Each grammar rule is a function that reads tokens through the cursor and returns or records what it read.

```ts
// src/parser/parser.ts
import { ExpectedTable, Kind, kindSet, ParseState, syncTo } from '@mermaid-js/core/parser-kit';
import type { ParseOptions, ParseResult } from '@mermaid-js/core/parser-kit';
import { checkLimit } from '@mermaid-js/core/limits';
import { parsePreamble, tokenCursor } from '@mermaid-js/shared/parser/preamble';
import type { TallyEntry, TallyModel } from '../model.ts';
import type { TallyDocument, TallyEntryNode } from './ast.ts';
import { lex } from './lexer.ts';
import { T } from './tokens.ts';

export interface TallyParseOptions extends ParseOptions {
  /** The integrator's cap on entries (`Limits.maxNodes`). */
  readonly maxNodes?: number;
}

export type TallyParseResult = ParseResult<TallyModel, TallyDocument>;

/** Human names for token kinds, for "Expected …, got …" messages. */
const EXPECTED = new ExpectedTable([
  ['`tally`', [T.Header]],
  ['an entry name', [T.Name]],
  ['`:`', [T.Colon]],
  ['a whole number', [T.Number]],
  ['a line break', [Kind.Newline]],
  ['the end of the text', [Kind.EOF]],
]);

/** Where recovery stops: the next line. */
const BOUNDARY = kindSet(Kind.Newline);
/** What may start a line of the body. */
const LINE_START = [T.Name, Kind.Newline, Kind.EOF];
/** Kinds a completion cursor follows instead of extending. */
const FOLLOW = kindSet(T.Colon);

/** Parse a tally diagram. Never throws: problems are diagnostics. */
export function parseTally(src: string, options: TallyParseOptions = {}): TallyParseResult {
  const st = new ParseState();
  const { pre, probe } = parsePreamble(src, options, st, FOLLOW);
  const tokens = lex(
    src,
    pre.bodyStart,
    pre.directives.map((d) => d.range)
  );
  const cur = tokenCursor(tokens, probe);
  const entries: TallyEntry[] = [];
  const children: TallyEntryNode[] = [];
  const seen = new Set<string>();

  /** Report what was expected here, then skip to the end of the line. */
  function fail(want: readonly number[]): void {
    st.diagnostics.unexpected(
      'UNEXPECTED',
      cur.range,
      EXPECTED.names(want),
      EXPECTED.name(cur.kind)
    );
    syncTo(cur, BOUNDARY);
  }

  /** `NAME COLON NUMBER` */
  function entry(): void {
    const start = cur.start;
    const name = cur.text;
    const nameRange = cur.range;
    cur.next();
    if (!cur.eat(T.Colon)) return fail([T.Colon]);
    if (!cur.at(T.Number)) return fail([T.Number]);
    const count = Number(cur.text);
    const range = { start, end: cur.end };
    cur.next();

    if (seen.has(name)) {
      // A semantic problem: report it and keep the statement.
      st.diagnostics.warning('TALLY_DUPLICATE', `\`${name}\` is counted twice.`, nameRange);
    }
    st.symbol(name, 'entry', nameRange, seen.has(name) ? 'ref' : 'def');
    seen.add(name);
    const ast = st.ids.node(name);
    entries.push({ name, count, ast });
    checkLimit(st.diagnostics, 'maxNodes', entries.length, options.maxNodes, 'entries', range);
    children.push({ id: ast, type: 'Entry', range, name, count });
    st.statement('entry', range);
  }

  // tally = { NEWLINE } HEADER { NEWLINE | Entry NEWLINE } [ Entry ] EOF
  while (cur.at(Kind.Newline)) cur.next();
  if (cur.at(T.Header)) cur.next();
  else fail([T.Header]);
  for (;;) {
    // Tell a completion probe what may start a line; this does nothing in a plain parse.
    cur.tested(LINE_START);
    if (cur.at(Kind.EOF)) break;
    if (cur.eat(Kind.Newline)) continue;
    if (!cur.at(T.Name)) {
      fail(LINE_START);
      continue;
    }
    entry();
    if (!cur.at(Kind.Newline) && !cur.at(Kind.EOF)) fail([Kind.Newline, Kind.EOF]);
  }

  const title = pre.frontMatter?.title;
  const model: TallyModel = { ...(title === undefined ? {} : { title }), entries };
  const ast: TallyDocument = {
    id: 'doc',
    type: 'Document',
    range: { start: pre.bodyStart, end: src.length },
    children,
  };
  return st.result(model, ast, tokens, options, probe);
}
```

What each part does:

- `parsePreamble` returns the preprocess result. The pipeline passes it in as `options.preprocessed`; when the parser is called alone, `parsePreamble` runs `preprocess` and keeps its diagnostics. It also creates the `Probe` when `options.probe` is set.
- `pre.bodyStart` is where the diagram text starts, after the front matter. The tokenizer starts there, and every range still points into the whole source.
- `tokenCursor` returns a `TokenCursor`, or a `ProbeCursor` when there is a probe. The cursor always rests on a significant token. `at` tests the current kind, `eat` consumes it when it matches, `next` moves on, and `text`, `start`, `end` and `range` describe the current token.
- `st.symbol` records an occurrence of a name. `st.statement` records a statement span; `st.beginStatement` and `st.endStatement` do the same for a block with statements inside.
- `st.result` builds the `ParseResult`. It includes the token stream only when `options.keepTokens` is set, and the probe result only when there was a probe.

Larger parsers in the repository are classes with one method per rule. The kit works the same way in both styles. Split the rules over several modules when the file grows: lint limits the length of a file and of a function.

## Reporting errors

A problem in the text is a `Diagnostic`:

```ts
interface Diagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string; // stable and machine-readable, for example UNCLOSED_LABEL
  message: string; // for the user
  range: Range; // { start, end }: offsets into the original source
  expected?: string[]; // what would have been accepted, at most 5 names
  related?: RelatedInfo[]; // a second place, for example where a block was opened
}
```

Rules for diagnostics:

- **Give a range.** Point at the token that is wrong, not at the whole line. Callers turn offsets into lines and columns with `LineIndex`; the parser never formats a position into the message.
- **Write the message in the user's terms.** Never show a token kind or a rule name. The `ExpectedTable` exists for this: it maps kinds to phrases such as "an entry name", and `Diagnostics.unexpected` builds `Expected <names>, got <found>.` from them. Put every kind the parser can expect in exactly one group of the table.
- **Use a stable `code`.** Tools and tests match on it. Use `related` to point back at the opener of something left unclosed.
- **Never throw, never log.** A parser returns for any input, including the empty text and binary noise. Lint forbids `console` in diagram packages.

### Error recovery

After an error the parser carries on, so three independent mistakes in a text give three diagnostics. Editors depend on this: the user sees every problem, and completion still works below a broken line.

The method is statement-boundary recovery. Report the error, then call `syncTo(cursor, boundaries)`, which moves the cursor to the next token whose kind is in `boundaries` (or to the end) without consuming it. Each diagram chooses its boundaries: a line break here, also `;` or `end` in other syntaxes. A parser that reads tokens by index uses `skipTo` in the same way.

With the parser above, this text has two errors:

```
tally
apples 3
pears: five
plums: 2
```

```ts
const src = 'tally\napples 3\npears: five\nplums: 2';
const { diagnostics, model } = parseTally(src);

diagnostics.map((d) => d.message);
// ['Expected `:`, got a whole number.', 'Expected a whole number, got an entry name.']
new LineIndex(src).position(diagnostics[0].range.start);
// { line: 1, column: 7 }: lines and columns count from 0
model.entries.map((e) => e.name);
// ['plums']
```

Two more rules:

- **A semantic problem does not end the statement.** A duplicate name, a bad number or an unknown option is a diagnostic, and the parser keeps reading the statement, so a syntax error later in the same statement is still reported.
- **Deeply nested rules can leave with `STOP`.** Record the diagnostic, `throw STOP`, and catch it in the statement loop, which then recovers. `STOP` is a single shared instance, so no stack trace is captured. `packages/diagram-json/src/parser/parser.ts` uses it.

A model that came with an error diagnostic may be incomplete. The pipeline does not draw it; it reports the errors.

## What is generated from the grammar file

The parser is not generated. `pnpm gen:grammar` reads `grammar/<type>.ebnf` and writes the files that must agree with it:

| File | Use |
| --- | --- |
| `src/generated/categories.ts` | The highlight category of each token kind (`tallyCategories`). The language facet exports it. |
| `src/generated/docs.ts` | The one-line documentation of each keyword, from the `(** … *)` comments (`tallyDocs`). Hover shows it. |
| `grammar/generated/<type>.tmLanguage.json`, `.monarch.json`, `.grammar`, `.tokens.js` | TextMate, Monarch and Lezer highlighters for editors. |
| The syntax reference page of the type | The grammar as readable documentation. |

To make the generator find the grammar, list it under `grammars:` in the package's `workspace.yaml`:

```yaml
grammars:
  - type: tally
    title: Tally diagram syntax
    kinds:
      module: parser/tokens.ts
      object: T
```

Run `pnpm gen:grammar` (or `pnpm regen`, which runs every generator) after each change to the grammar file or to the token kinds, and commit what it writes. Never edit a generated file by hand. `pnpm check:grammar` fails when a generated file is out of date, and CI runs it.

The grammar file has a second job in tests. A reference parser and a sentence generator are built from it at test time, and the hand-written parser must agree with them (see below).

## What editor support needs from the parser

Each diagram package exports a `LanguageFacet` from its `./language` subpath. The language service uses it for diagnostics, highlighting, completion, hover, folding, the outline, go to definition and rename. The facet is mostly a thin wrapper, so the parser has to deliver the following:

| Feature | What the parser must do |
| --- | --- |
| Diagnostics | Report N errors for N mistakes, in source order, with exact ranges. Never throw. |
| Highlighting | Return the token stream when `options.keepTokens` is set, with every character of code inside a token of the right kind. |
| Completion | Honour `options.probe`: use `ProbeCursor` so the kinds tested at the cursor are recorded, call `cur.tested(kinds)` where a loop would stop without testing, and report tokenizer modes with `probe.lexed(start, end, mode)` when the tokenizer has modes. |
| Folding and outline | Record a statement span for each statement, and a block span from the block's keyword to its closer. |
| Definition, references, rename | Record a symbol for each occurrence of a name. The range must be exactly the name, or the name with its quotes. |
| Diagram-to-code mapping | Give every AST node its source range and a stable id. For nodes with an editable display label, set `labelRange` (and `labelTextRange` when quotes or Markdown delimiters wrap the text, plus `labelSource` when a later mention supplies the rendered label) using `labelRanges` and `setLabel` from `@mermaid-js/core/parser-kit`. |

The facet's `parse` gets the whole document and must be pure and synchronous: the same text gives the same result and nothing is kept between calls. Code reachable from `./language` must not import the layout or the renderer. A lint rule and a bundle test enforce that.

For the facet object itself, completion and hover helpers, and the tests it must pass, see [Adding a new diagram type](./new-diagram.md#editor-support-the-language-facet).

## Performance and safety rules

Diagram text is untrusted input. A parser runs on every keystroke in an editor and on servers that render other people's diagrams. These rules keep it fast and safe. Lint or tests check most of them.

- **Linear time.** Every scan reads each character a bounded number of times. Do not rescan from the start of a line or a block on failure.
- **No nested quantifiers in regular expressions.** The lint rule `mermaid/no-nested-quantifier` rejects a quantifier inside a repeated group, such as `(a+)+`, because it can take exponential time on crafted input. It also rejects an unbounded quantifier right before `$` with nothing to anchor it, such as `/\s+$/`, which is quadratic on a long run. Write a scan loop instead, or flatten the pattern.
- **Sticky regular expressions only.** `matchAt` and `execAt` throw a `TypeError` for a pattern without the `y` flag. A sticky pattern matches at one offset and cannot search ahead through the text.
- **Named char codes.** The lint rule `mermaid/no-magic-char-code` rejects comparisons of a char code with a bare number. Use the constants from the parser kit.
- **No module state.** The lint rule `mermaid/no-module-state` forbids top-level `let` and `var` in diagram packages. Tables are built once as `const`. Everything that changes during a parse is created inside the parse call, so two parses never affect each other.
- **Input size limits.** The pipeline refuses a text longer than `Limits.maxSourceLength` before the parser sees it. The parser enforces the limits on what the text builds: call `checkLimit` from `@mermaid-js/core/limits` after adding each node or edge (`maxNodes`, `maxEdges`), and `checkDepth` for nesting (`maxDepth`). A breach is an error diagnostic with a limit code such as `NODE_LIMIT`. The limits come from the page or app that renders the diagram. Diagram text cannot raise them.
- **Bound recursion.** A parser that recurses once per nesting level needs its own cap, or a text of ten thousand `[` overflows the stack. The JSON diagram parser stops at a fixed depth (`MAX_JSON_DEPTH`) and reports an error.
- **No DOM, no clock, no global config, no console.** The parser gets everything as arguments. Its tests run in plain Node.
- **Do the editor-only work only when asked.** `mermaid` may ask for a lean parse (`{ lean: true }`) when only the drawing reads the result. A parser may then skip the AST, the symbols and the statement spans, and return a `LeanParseResult`. This is optional: a parser that always returns a full result is correct. If you support it, guard the work with `ParseState.lean` and set `leanParse: true` on the plugin.

Render speed has limits that CI enforces, and parsing is part of every render. Tests that measure time assert ratios, for example that a text ten times longer takes about ten times as long. They never assert absolute times.

## Testing a tokenizer and a parser

Tests are `*.spec.ts` files beside the source and run with vitest in plain Node. No build is needed.

| Spec | What it checks |
| --- | --- |
| `src/parser/lexer.spec.ts` | The token list of each construct, as in step 4. |
| `src/parser/parse.spec.ts` | The model, the AST ids and ranges, the symbols and the statement spans of valid texts. |
| `src/parser/recovery.spec.ts` | One diagnostic per error, with code, message and range; the parse continues after each; no input throws. |
| `packages/conformance/src/<type>/grammar/differential.spec.ts` | The hand-written parser and the reference parser built from the grammar file agree on accept or reject, and on the shape of the AST, for every fixture of the type. |
| `packages/conformance/src/<type>/grammar/sentences.spec.ts` | The same agreement over sentences generated from the grammar file. |
| `tools/gen-grammar/src/<type>-agreement.spec.ts` | The category table and the three generated highlighters give every token the same category. |

Copy the conformance and agreement specs from a small type. `packages/conformance/src/json/` and `tools/gen-grammar/src/json-agreement.spec.ts` are short and have no dependency on Mermaid 12.

Useful assertions for a parser:

- Parsing the same text twice, with another parse in between, gives equal results.
- `JSON.parse(JSON.stringify(model))` equals the model.
- A parse with `probe` set returns the same result as one without, apart from the `probe` field.
- The same text with `\r\n` line breaks gives the same model, with ranges that still point at the right text.

Put longer test sources in `.mmd` fixture files, not in arrays of strings inside a spec. Fixtures under `e2e/diagrams/<type>/` are also read by the corpus tests and the visual tests.

Run the scoped commands while you work. Replace `tally` with your type:

```bash
pnpm vitest run packages/diagram-tally/src/parser      # the tokenizer and parser specs
pnpm vitest run packages/diagram-tally                 # every spec of the package
pnpm vitest run packages/conformance/src/tally         # grammar differential and other conformance specs
pnpm vitest run tools/gen-grammar/src/tally-agreement.spec.ts
pnpm --filter @mermaid-js/diagram-tally typecheck
pnpm eslint --quiet packages/diagram-tally
pnpm check:grammar                                     # generated files are up to date
```

The vitest argument is a path filter, so a folder runs every spec below it. [Testing](./testing.md) describes the full test setup and what CI runs.

## If you know the v12 jison grammars

Mermaid 12 parsed most diagram types with a parser generated from a `.jison` file, and some with Langium. The concepts map as follows:

| Mermaid 12 | Now |
| --- | --- |
| Lexer rules and start conditions in the `.jison` file | A hand-written `lexer.ts`; the rules and modes are also written down in `grammar/<type>.ebnf`, in the same first-match order |
| Token names as strings | Numeric kinds in `tokens.ts` |
| Grammar productions with actions that call `yy` (the diagram's db) | Functions in `parser.ts` that build the model directly; there is no db object and no global state |
| A parser generated at build time | Nothing is generated for parsing; `pnpm gen:grammar` generates highlighters and tables from the grammar file |
| `parse()` throws at the first error | The parser returns every error as a diagnostic with a range and recovers at the next statement |
| Comments and directives removed from the text before parsing | The source is never rewritten; comments and directives are trivia tokens |

For a diagram type that Mermaid 12 already has, the syntax it accepts is the contract. The tokenizer of such a type is compared token by token with the Mermaid 12 lexer in `packages/conformance/src/<type>/lexer-parity.spec.ts` before any parser rule is written.
