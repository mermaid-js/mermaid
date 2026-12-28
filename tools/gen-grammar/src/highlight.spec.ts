import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildParserFile } from '@lezer/generator';
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight';
import type { LRParser } from '@lezer/lr';
import * as oniguruma from 'vscode-oniguruma';
import * as vsctm from 'vscode-textmate';
import { parseGrammar } from './ebnf.ts';
import { generate, generatedDir, grammarPath } from './generate.ts';
import { lezerGrammar, lezerTokens } from './highlight.ts';
import { lezerCategorise } from './highlight-testing.ts';
import { highlighters } from './agreement-testing.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const files = generate(read);
const out = (name: string) => files.get(`${generatedDir('flowchart')}/${name}`) ?? '';

const SAMPLE = [
  'flowchart LR',
  '  %% a comment',
  '  A["a label"] -->|go| B(round)',
  '  subgraph one',
  '    C{{hex}} -.-> D',
  '  end',
  '  click A "https://example.com"',
  '  classDef hot fill:#f96',
];

/** [text, kind] pairs a highlighter must produce somewhere in SAMPLE. */
const EXPECTED: [string, string][] = [
  ['flowchart', 'keyword'],
  ['a label', 'string'],
  ['-->', 'operator'],
  ['go', 'string'],
  ['subgraph', 'keyword'],
  ['-.->', 'operator'],
  ['%% a comment', 'comment'],
  ['classDef', 'keyword'],
];

describe('generated highlighters', () => {
  it('highlights a staff node named orgchart-beta and returns to the body', async () => {
    const source = 'orgchart\n  CEO\n    staff orgchart-beta %% comment\ntitle Team\n';
    const label = 'orgchart-beta';
    const offset = source.indexOf(label);
    const title = source.indexOf('title Team');
    for (const [name, categorise] of await highlighters('orgchart')) {
      const categories = categorise(source);
      expect(categories.slice(offset, offset + label.length), name).toEqual(
        Array.from({ length: label.length }, () => 'Variable')
      );
      expect(categories.slice(title, title + 'title Team'.length), name).toEqual(
        Array.from({ length: 'title Team'.length }, () => 'Keyword')
      );
    }
  });

  it.each(['staff', 'staff %% waiting'])(
    'returns to the body after an incomplete %s line',
    async (line) => {
      const source = `orgchart\n  CEO\n    ${line}\ntitle Team\n`;
      const title = source.indexOf('title Team');
      for (const [name, categorise] of await highlighters('orgchart')) {
        expect(categorise(source).slice(title, title + 'title Team'.length), name).toEqual(
          Array.from({ length: 'title Team'.length }, () => 'Keyword')
        );
      }
    }
  );

  it.each(['orgchart', 'orgchart-beta'])(
    'highlights orgchart node labels after a %s header',
    async (header) => {
      const source = `${header}\n  CEO\n    orgchart\n    staff orgchart\n`;
      for (const [name, categorise] of await highlighters('orgchart')) {
        const categories = categorise(source);
        expect(categories.slice(0, header.length), name).toEqual(
          Array.from({ length: header.length }, () => 'Keyword')
        );
        for (const offset of [
          source.indexOf('orgchart', header.length),
          source.lastIndexOf('orgchart'),
        ]) {
          expect(categories.slice(offset, offset + 'orgchart'.length), name).toEqual(
            Array.from({ length: 'orgchart'.length }, () => 'Variable')
          );
        }
      }
    }
  );

  it('are up to date with the grammar file', () => {
    for (const [path, content] of files) expect(read(path), path).toBe(content);
    expect(files.has('v13/docs/syntax/flowchart.md')).toBe(true);
    expect(read(grammarPath('flowchart')).length).toBeGreaterThan(0);
  });

  it('TextMate grammar loads in vscode-textmate and scopes the sample', async () => {
    const require = createRequire(import.meta.url);
    const wasm = readFileSync(join(dirname(require.resolve('vscode-oniguruma')), 'onig.wasm'));
    await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    const registry = new vsctm.Registry({
      onigLib: Promise.resolve({
        createOnigScanner: (p: string[]) => new oniguruma.OnigScanner(p),
        createOnigString: (s: string) => new oniguruma.OnigString(s),
      }),
      loadGrammar: async () => vsctm.parseRawGrammar(out('flowchart.tmLanguage.json'), 'x.json'),
    });
    const grammar = await registry.loadGrammar('source.mermaid-flowchart');
    expect(grammar).toBeTruthy();
    const seen: [string, string][] = [];
    let state = vsctm.INITIAL;
    for (const line of SAMPLE) {
      const r = (grammar as vsctm.IGrammar).tokenizeLine(line, state);
      for (const t of r.tokens) {
        seen.push([line.slice(t.startIndex, t.endIndex).trim(), t.scopes.join(' ')]);
      }
      state = r.ruleStack;
    }
    const kind: Record<string, string> = {
      keyword: 'keyword.control',
      string: 'string',
      operator: 'keyword.operator',
      comment: 'comment',
    };
    for (const [text, k] of EXPECTED) {
      expect(
        seen.some(([s, scopes]) => s === text && scopes.includes(kind[k] ?? k)),
        `${text} as ${k}`
      ).toBe(true);
    }
  });

  it('Monarch tokenizer is well-formed and scopes the sample', () => {
    const def = JSON.parse(out('flowchart.monarch.json')) as {
      tokenizer: Record<string, [string, { token: string; next?: string; switchTo?: string }][]>;
    };
    // A minimal Monarch interpreter: first matching rule, @pop / @state / switchTo.
    const states = def.tokenizer;
    const seen: [string, string][] = [];
    let stack = ['root'];
    for (const line of SAMPLE) {
      let p = 0;
      for (let guard = 0; p <= line.length && guard < 1000; guard++) {
        const rules = states[stack[stack.length - 1] ?? 'root'] ?? [];
        let hit = false;
        for (const [pattern, action] of rules) {
          const re = new RegExp(pattern, 'y');
          re.lastIndex = p;
          const m = re.exec(line);
          if (!m) continue;
          const next = action.switchTo ?? action.next;
          if (m[0].length === 0 && !next) continue;
          seen.push([m[0].trim(), action.token]);
          if (next === '@pop') stack = stack.length > 1 ? stack.slice(0, -1) : stack;
          else if (action.switchTo) stack = [...stack.slice(0, -1), next?.slice(1) ?? 'root'];
          else if (next) stack = [...stack, next.slice(1)];
          p += m[0].length;
          hit = true;
          break;
        }
        if (p >= line.length) break;
        if (!hit) p++;
      }
      for (const s of Object.keys(states)) expect(states[s]?.length).toBeGreaterThan(0);
    }
    for (const [text, k] of EXPECTED) {
      expect(
        seen.some(([s, token]) => s === text && token === k),
        `${text} as ${k}`
      ).toBe(true);
    }
  });

  it('Lezer grammar builds with lezer-generator and highlights the sample', async () => {
    const built = buildParserFile(out('flowchart.grammar'), {
      fileName: 'flowchart.grammar',
      moduleStyle: 'es',
    });
    // Written where `@lezer/*` resolves, as a consumer's build output would be.
    const dir = join(root, 'tools/gen-grammar/node_modules/.cache/lezer');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'flowchart.parser.js'), built.parser);
    writeFileSync(join(dir, 'flowchart.parser.terms.js'), built.terms);
    writeFileSync(join(dir, 'flowchart.tokens.js'), out('flowchart.tokens.js'));
    const { parser } = (await import(pathToFileURL(join(dir, 'flowchart.parser.js')).href)) as {
      parser: LRParser;
    };
    const text = SAMPLE.join('\n');
    const highlighter = tagHighlighter([
      { tag: tags.keyword, class: 'keyword' },
      { tag: tags.string, class: 'string' },
      { tag: tags.operator, class: 'operator' },
      { tag: tags.lineComment, class: 'comment' },
    ]);
    const seen: [string, string][] = [];
    highlightTree(parser.parse(text), highlighter, (from, to, cls) => {
      seen.push([text.slice(from, to).trim(), cls]);
    });
    for (const [t, k] of EXPECTED) {
      expect(
        seen.some(([s, c]) => s === t && c === k),
        `${t} as ${k}`
      ).toBe(true);
    }
  });
});

const LINE_START_CASES: readonly [
  grammar: string,
  source: string,
  needle: string,
  category: string,
][] = [
  ['kanban', 'kanban\n  accTitle: y\n', 'accTitle: y', 'Keyword'],
  ['kanban', 'kanban\naccTitle: y\n', 'accTitle: y', 'Keyword'],
  ['kanban', 'kanban\n  todo[x] accTitle: y\n', 'accTitle: y', 'Variable'],
  ['kanban', 'kanban\n  todo[x]accTitle: y\n', 'accTitle: y', 'Variable'],
  ['usecase', 'usecase-beta\n  %% a comment\n', '%% a comment', 'Comment'],
  ['usecase', 'usecase-beta\n  actor A %% not a comment\n', '%%', 'Punctuation'],
  ['usecase', 'usecase-beta\n  accTitle: y\n', 'accTitle: y', 'Keyword'],
  ['usecase', 'usecase-beta\n  actor A accTitle: y\n', 'accTitle', 'Variable'],
  ['requirement', 'requirementDiagram\n  direction TB\n', 'direction TB', 'Keyword'],
  ['requirement', 'requirementDiagram\n\u00a0direction TB\n', 'direction TB', 'Keyword'],
  ['requirement', 'requirementDiagram\n\fdirection TB\n', 'direction TB', 'Keyword'],
  ['requirement', 'requirementDiagram\n \u00a0 direction TB\n', 'direction TB', 'Keyword'],
  ['requirement', 'requirementDiagram\n  a - traces -> direction TB\n', 'direction TB', 'Variable'],
  ['requirement', 'requirementDiagram\n  a\u00a0direction TB\n', 'direction TB', 'Variable'],
  ['c4beta', 'c4-beta dynamic\n  1: a --> b\n', '1', 'Constant'],
  ['c4beta', 'c4-beta dynamic\n  a --> b, 1: label\n', '1', 'Variable'],
  ['c4beta', 'c4-beta dynamic\n\u00a01: a --> b\n', '1', 'Variable'],
  ['agentflow', '  %% direction TB\nagentflow LR\n  A --> B\n', '%% direction TB', 'Comment'],
  ['agentflow', 'global %% direction TB\nagentflow LR\n  A --> B\n', '%% direction TB', 'Keyword'],
];

describe('Lezer line-start lookbehind rules (mermaid-js/mermaid#9241)', () => {
  const cacheDir = join(root, 'tools/gen-grammar/node_modules/.cache/lezer-bol');
  const loaded = new Map<string, Promise<(text: string) => string[]>>();
  const categorise = (grammar: string) => {
    let run = loaded.get(grammar);
    if (!run) {
      const dir = generatedDir(grammar === 'c4beta' ? 'c4' : grammar);
      run = lezerCategorise(
        files.get(`${dir}/${grammar}.grammar`) ?? '',
        files.get(`${dir}/${grammar}.tokens.js`) ?? '',
        grammar,
        cacheDir
      );
      loaded.set(grammar, run);
    }
    return run;
  };

  it.each(LINE_START_CASES)('%s: %j highlights %j as %s', async (grammar, source, needle, want) => {
    const cats = (await categorise(grammar))(source);
    const start = source.indexOf(needle);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(cats.slice(start, start + needle.length)).toEqual(
      Array.from({ length: needle.length }, () => want)
    );
  });

  it('rewrites (?<=(?:^|\\n)[\\t ]*) to ^ so bol guards mid-line matches', async () => {
    const g = parseGrammar(
      [
        '@lexer',
        'KW /(?<=(?:^|\\n)[\\t ]*)foo\\b/ :keyword ;',
        'ID /[a-z]+/ :variable ;',
        '- /[\\t ]+/ ;',
        'NL /\\n/ ;',
        '@grammar',
        'doc = { KW | ID | NL } ;',
      ].join('\n')
    );
    const names = { id: 'mermaid-bol-test', extensions: ['mmd'] };
    const tokens = lezerTokens(g, names, './bol-test.parser.terms.js');
    expect(tokens).toContain('"^foo\\\\b"');
    const run = await lezerCategorise(
      lezerGrammar(g, names, './bol-test.tokens.js'),
      tokens,
      'bol-test',
      cacheDir
    );
    const cats = run('  foo\nbar foo\n');
    expect(cats.slice(2, 5)).toEqual(['Keyword', 'Keyword', 'Keyword']);
    expect(cats.slice(10, 13)).toEqual(['Variable', 'Variable', 'Variable']);
  });
});
