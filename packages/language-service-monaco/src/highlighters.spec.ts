/**
 * First-paint Monarch tokens per diagram type (D134, #190), run with Monaco's own Monarch
 * lexer: every model of the language is coloured by its detected type's generated Monarch
 * file, loaded when a model of the type first shows up; a type with none gets no colours.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { diagramStart, preprocess } from '@mermaid-js/core/preprocess';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import type * as Monaco from 'monaco-editor';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { combineMonarch } from './highlighters.ts';
import type { MonarchDefinition } from './highlighters.ts';
import { fakeMonaco } from './testing/fake-monaco.ts';
import type { FakeMonaco } from './testing/fake-monaco.ts';
import { monarchSpans, monarchTokenizer } from './testing/monarch.ts';
import { highlighted, sampleOf } from '../scripts/highlighted.ts';
import { MONARCH_HIGHLIGHTERS, registerMermaid, watchHighlighters } from './index.ts';
import type { MermaidRegistration } from './index.ts';

let fake: FakeMonaco;
let reg: MermaidRegistration | undefined;
afterEach(() => reg?.dispose());

async function setUp(): Promise<void> {
  fake = fakeMonaco();
  reg = await registerMermaid(fake.monaco, { delay: 0 });
}

const monarch = () => fake.monarch.get('mermaid') as Monaco.languages.IMonarchLanguage;
const spans = (text: string) => monarchSpans(monarch(), text);

/** The highlighted types (each package's manifest), each with its first-paint sample. */
const TYPES = highlighted();
const SAMPLES = Object.fromEntries(TYPES.map((h) => [h.id, sampleOf(h, 'sample')]));
/** The documents the tests below, which are about the dispatch and not one type, use. */
const DOCS = {
  flowchart: 'flowchart LR\n  A --> B\n',
  sequence: 'sequenceDiagram\n  Alice->>Bob: Hi\n',
  class: 'classDiagram\n  class Animal\n',
  er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n',
};

describe('the per-type Monarch highlighters (D134)', () => {
  it('has a row for each first-party facet, and each one a sample', () => {
    const facets = [...new Set(firstPartyFacets.filter((e) => e.load).map((e) => e.id))];
    expect(Object.keys(MONARCH_HIGHLIGHTERS).sort()).toEqual(facets.sort());
    expect(Object.keys(SAMPLES).sort()).toEqual(facets.sort());
  });

  it.each(Object.entries(SAMPLES))('colours a %s model with its own grammar', async (id, text) => {
    await setUp();
    fake.createModel(`file:///${id}.mmd`, text);
    const header = text.split(/\s/)[0]!;
    await vi.waitFor(() => expect(spans(text)[0]).toBe(`${header}:keyword.mermaid-${id}`));
    expect(spans(text).every((s) => s.endsWith(`.mermaid-${id}`))).toBe(true);
  });

  it('highlights a sequence diagram as sequence, not as flowchart', async () => {
    await setUp();
    fake.createModel('file:///s.mmd', DOCS.sequence);
    await vi.waitFor(() =>
      expect(spans(DOCS.sequence)).toEqual([
        'sequenceDiagram:keyword.mermaid-sequence',
        'Alice:variable.mermaid-sequence',
        '->>:operator.mermaid-sequence',
        'Bob:variable.mermaid-sequence',
        ': Hi:string.mermaid-sequence',
      ])
    );
  });

  it('loads only the types its models have', async () => {
    await setUp();
    fake.createModel('file:///f.mmd', DOCS.flowchart);
    await vi.waitFor(() =>
      expect(spans(DOCS.flowchart)[0]).toBe('flowchart:keyword.mermaid-flowchart')
    );
    const states = Object.keys(monarch().tokenizer);
    expect(states.some((s) => s.startsWith('flowchart__'))).toBe(true);
    for (const other of ['sequence', 'class', 'state', 'er', 'journey']) {
      expect(states.some((s) => s.startsWith(`${other}__`))).toBe(false);
    }
    expect(spans(DOCS.sequence)).toEqual([]);
  });

  it('colours two models of different types at once', async () => {
    await setUp();
    fake.createModel('file:///f.mmd', DOCS.flowchart);
    fake.createModel('file:///e.mmd', DOCS.er);
    await vi.waitFor(() => {
      expect(spans(DOCS.flowchart)[0]).toBe('flowchart:keyword.mermaid-flowchart');
      expect(spans(DOCS.er)[0]).toBe('erDiagram:keyword.mermaid-er');
    });
  });

  it('re-picks when an edit changes the type', async () => {
    await setUp();
    const model = fake.createModel('file:///x.mmd', DOCS.flowchart);
    await vi.waitFor(() =>
      expect(spans(DOCS.flowchart)[0]).toBe('flowchart:keyword.mermaid-flowchart')
    );
    model.setValue(DOCS.class);
    await vi.waitFor(() => expect(spans(DOCS.class)[0]).toBe('classDiagram:keyword.mermaid-class'));
  });

  it('finds the type after front matter, directives and comments', async () => {
    await setUp();
    const text = '---\ntitle: T\n---\n%%{init: {}}%%\n%% note\nsequenceDiagram\n  A->>B: x\n';
    fake.createModel('file:///fm.mmd', text);
    await vi.waitFor(() =>
      expect(spans(text)).toContain('sequenceDiagram:keyword.mermaid-sequence')
    );
    // The front matter is read as front matter, whatever the type.
    expect(spans(text)[0]).toBe('---:annotation.mermaid');
  });

  it('ends a directive line before the fence at its first `}%%`, as core does (D704)', async () => {
    const def = combineMonarch(new Map([['sequence', await MONARCH_HIGHLIGHTERS.sequence.load()]]));
    const fm = '---\ntitle: T\n---\nsequenceDiagram\n';
    expect(monarchSpans(def, `%%{init: {}}%%\n${fm}`)).toContain('---:annotation.mermaid');
    // Text after the directive's close: core finds no front matter, so neither does Monarch.
    expect(monarchSpans(def, `%%{init: {}}%% x }%%\n${fm}`)).not.toContain(
      '---:annotation.mermaid'
    );
  });

  it('reads the ER grammar case-insensitively, as its own definition says', async () => {
    await setUp();
    const text = 'erDiagram\n  A |O--O{ B : has\n';
    fake.createModel('file:///er.mmd', text);
    await vi.waitFor(() => expect(spans(text)[0]).toBe('erDiagram:keyword.mermaid-er'));
    // `|O` and `O{` are the cardinalities `|o` and `o{`: the same tokens as lower case.
    const lower = text.replace(/O/g, 'o');
    expect(spans(text).map((x) => x.replace(/O/g, 'o'))).toEqual(spans(lower));
  });

  it.each([
    ['a type v12 does not know', 'notADiagram\n  A --> B\n'],
    ['a header being typed', 'flo'],
  ])('colours nothing for %s, not as flowchart', async (_label, text) => {
    await setUp();
    fake.createModel('file:///f.mmd', DOCS.flowchart);
    fake.createModel('file:///u.mmd', text);
    await vi.waitFor(() =>
      expect(spans(DOCS.flowchart)[0]).toBe('flowchart:keyword.mermaid-flowchart')
    );
    expect(spans(text)).toEqual([]);
  });

  it('picks the type the service detects, over the corpus', async () => {
    const loaded = new Map<string, MonarchDefinition>();
    for (const [id, row] of Object.entries(MONARCH_HIGHLIGHTERS)) loaded.set(id, await row.load());
    const def = combineMonarch(loaded);
    const tokenize = monarchTokenizer(def);
    const mmd = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? mmd(join(dir, e.name))
          : e.name.endsWith('.mmd')
            ? [readFileSync(join(dir, e.name), 'utf8')]
            : []
      );
    const headers = [
      'flowchart LR',
      'flowchart-elk TD',
      'graph TD',
      'graphs',
      'sequenceDiagram',
      'classDiagram-v2',
      'stateDiagram-v2',
      'erDiagram',
      'gitGraph',
      'pie',
      'radar-beta',
      'swimlane-beta',
      'requirementDiagram',
      'info',
      'C4Context',
      'flowchart LR\n  A[C4Container] --> B',
    ];
    const texts = [...headers, ...mmd(join(import.meta.dirname, '../../../e2e/diagrams'))];
    expect(texts.length).toBeGreaterThan(2000);
    const wrong: string[] = [];
    const pastFirstLine = new Set<string>();
    for (const text of texts) {
      const pre = preprocess(text);
      if (pre.bodyStart >= text.length) continue;
      const start = diagramStart(text, pre);
      const body = text.slice(start);
      const entry = firstPartyFacets.find((e) => e.detector(body));
      // c4-beta shares `c4` and yaml shares `json` as secondary grammars of multi-grammar
      // packages: the per-facet Monarch maps colour only each package's primary syntax headers.
      if (entry?.type === 'c4beta' || entry?.type === 'yaml') continue;
      const id = entry?.id;
      // The one thing a line-based tokenizer cannot follow: a detector that matches past the
      // first line. None does since D451 anchored c4's headers (v12 found `C4Container|…`
      // anywhere in the text).
      const onFirstLine = firstPartyFacets.find((e) => e.detector(body.split('\n')[0]!))?.id;
      if (id !== onFirstLine) {
        pastFirstLine.add(id ?? 'none');
        continue;
      }
      const want = id !== undefined && Object.hasOwn(MONARCH_HIGHLIGHTERS, id) ? id : undefined;
      // The type whose grammar coloured the first styled token from the diagram's start on.
      const line = text.slice(0, start).split('\n').length - 1;
      const col = start - (text.lastIndexOf('\n', start - 1) + 1);
      const first = tokenize(text).find(
        (t) => t.type !== '' && (t.line > line || (t.line === line && t.start >= col))
      );
      const got = first?.type.match(/\.mermaid-(\w+)$/)?.[1];
      if (got !== want) wrong.push(`${JSON.stringify(body.slice(0, 40))}: ${want} != ${got}`);
    }
    expect(wrong).toEqual([]);
    expect([...pastFirstLine]).toEqual([]);
  }, 60_000);

  it('does not watch or schedule checks for models of other languages', () => {
    vi.useFakeTimers();
    try {
      const f = fakeMonaco();
      const service = createLanguageService();
      const update = vi.spyOn(service, 'update');
      const existing = f.createModel('file:///a.ts', DOCS.flowchart, 'typescript');
      const onChange = vi.spyOn(existing, 'onDidChangeContent');
      const onDispose = vi.spyOn(existing, 'onWillDispose');

      const watcher = watchHighlighters(f.monaco, service, 'mermaid', 150);
      try {
        expect(onChange).not.toHaveBeenCalled();
        expect(onDispose).not.toHaveBeenCalled();

        const created = f.createModel('file:///b.json', DOCS.sequence, 'json');
        existing.setValue(DOCS.class);
        created.setValue(DOCS.er);

        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(300);
        expect(update).not.toHaveBeenCalled();
      } finally {
        watcher.dispose();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts watching on switch to the language and cleans up on switch away', async () => {
    vi.useFakeTimers();
    try {
      const f = fakeMonaco();
      const service = createLanguageService();
      const model = f.createModel('file:///switch.txt', DOCS.flowchart, 'plaintext');
      let changeDisposes = 0;
      let disposeDisposes = 0;
      const origChange = model.onDidChangeContent;
      const origDispose = model.onWillDispose;
      const onChange = vi.spyOn(model, 'onDidChangeContent').mockImplementation((listener) => {
        const sub = origChange(listener);
        return {
          dispose() {
            changeDisposes++;
            return sub.dispose();
          },
        };
      });
      const onDispose = vi.spyOn(model, 'onWillDispose').mockImplementation((listener) => {
        const sub = origDispose(listener);
        return {
          dispose() {
            disposeDisposes++;
            return sub.dispose();
          },
        };
      });
      const loadFlow = vi.spyOn(MONARCH_HIGHLIGHTERS.flowchart, 'load');
      const loadSeq = vi.spyOn(MONARCH_HIGHLIGHTERS.sequence, 'load');
      const loadEr = vi.spyOn(MONARCH_HIGHLIGHTERS.er, 'load');

      const watcher = watchHighlighters(f.monaco, service, 'mermaid', 150);
      try {
        expect(onChange).not.toHaveBeenCalled();
        expect(onDispose).not.toHaveBeenCalled();

        f.setModelLanguage(model, 'mermaid');
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onDispose).toHaveBeenCalledTimes(1);
        expect(loadFlow).toHaveBeenCalledTimes(1);
        await loadFlow.mock.results[0]!.value;
        await Promise.resolve();
        expect(
          Object.keys((f.monarch.get('mermaid') as Monaco.languages.IMonarchLanguage).tokenizer)
        ).toContain('flowchart__root');

        // Edit schedules a debounced check; switching language away cancels both timer and listeners.
        model.setValue(DOCS.sequence);
        expect(vi.getTimerCount()).toBe(1);
        f.setModelLanguage(model, 'plaintext');
        expect(changeDisposes).toBe(1);
        expect(disposeDisposes).toBe(1);
        expect(vi.getTimerCount()).toBe(0);

        vi.advanceTimersByTime(300);
        expect(loadSeq).not.toHaveBeenCalled();
        model.setValue(DOCS.class);
        expect(vi.getTimerCount()).toBe(0);

        // Switching back to the language resumes watching and handles subsequent edits.
        f.setModelLanguage(model, 'mermaid');
        expect(onChange).toHaveBeenCalledTimes(2);
        model.setValue(DOCS.er);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(150);
        expect(loadEr).toHaveBeenCalledTimes(1);
        await loadEr.mock.results[0]!.value;
        await Promise.resolve();
        expect(
          Object.keys((f.monarch.get('mermaid') as Monaco.languages.IMonarchLanguage).tokenizer)
        ).toContain('er__root');
      } finally {
        watcher.dispose();
        loadFlow.mockRestore();
        loadSeq.mockRestore();
        loadEr.mockRestore();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not schedule a check when an earlier edit listener switches the language', () => {
    vi.useFakeTimers();
    const f = fakeMonaco();
    const model = f.createModel('file:///switch.mmd', DOCS.flowchart);
    const listener = model.onDidChangeContent(() => f.setModelLanguage(model, 'plaintext'));
    const watcher = watchHighlighters(f.monaco, createLanguageService(), 'mermaid');
    try {
      model.setValue(DOCS.sequence);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      watcher.dispose();
      listener.dispose();
      vi.useRealTimers();
    }
  });
});
