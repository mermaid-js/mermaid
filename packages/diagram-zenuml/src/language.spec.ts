import { describe, expect, it } from 'vitest';
import type { Range } from '@mermaid-js/core/parser-kit';
import {
  language,
  parseZenuml,
  T,
  zenumlCategories,
  zenumlDocs,
  zenumlLanguage,
} from './language.ts';

function completeAt(marked: string) {
  const offset = marked.indexOf('|');
  const text = marked.slice(0, offset) + marked.slice(offset + 1);
  const result = zenumlLanguage.parse(text, { keepTokens: true, probe: offset });
  return zenumlLanguage.completions(result.probe!, { text, result });
}

function hoverAt(text: string, needle: string, delta = 0) {
  const offset = text.indexOf(needle) + delta;
  const result = zenumlLanguage.parse(text, { keepTokens: true });
  const symbol = result.symbols.find((s) => s.range.start <= offset && offset <= s.range.end);
  const tokens = result.tokens!;
  let token: { kind: number; range: Range } | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens.start[i] ?? 0;
    const end = tokens.end[i] ?? 0;
    if (start <= offset && offset <= end && start < end) {
      token = { kind: tokens.kind[i]!, range: { start, end } };
      break;
    }
  }
  return zenumlLanguage.hover({ offset, symbol, token }, { text, result });
}

describe('zenuml language facet: metadata, parse, categories, folding', () => {
  const sample = [
    'zenuml',
    '  title Book Borrow',
    '  @Actor Alice',
    '  @Database BookRepo',
    '  group Core {',
    '    BookService',
    '  }',
    '  BookService.borrow(id) {',
    '    if (ok == true) {',
    '      BookRepo.save(id)',
    '    } else {',
    '      BookService-->Alice: failed',
    '    }',
    '    return ok',
    '  }',
  ].join('\n');

  it('exports the facet under `language` with participant namespace', () => {
    expect(zenumlLanguage.id).toBe('zenuml');
    expect(language).toBe(zenumlLanguage);
    expect(zenumlLanguage.namespaces).toEqual([['participant']]);
  });

  it('parses with tokens, symbols, multi-line folding spans and full category coverage', () => {
    const result = zenumlLanguage.parse(sample, { keepTokens: true });
    expect(result.diagnostics).toEqual([]);
    expect(result.tokens!.length).toBeGreaterThan(10);
    expect(result.symbols.some((s) => s.name === 'Alice' && s.role === 'def')).toBe(true);
    expect(result.symbols.some((s) => s.name === 'Alice' && s.role === 'ref')).toBe(true);
    for (let i = 0; i < result.tokens!.length; i++) {
      expect(zenumlCategories[result.tokens!.kind[i]!]).toBeDefined();
    }
    const multiLine = result.statements.filter((s) =>
      sample.slice(s.range.start, s.range.end).includes('\n')
    );
    expect(multiLine.length).toBeGreaterThanOrEqual(2);
  });
});

describe('zenuml language facet: isValidId, quoteId and rename round-trip', () => {
  it.each(['A', 'Alice', 'Book_Service', 'my-service', '2ndSvc', 'café', 'Z'])(
    'accepts %j as an unquoted participant id',
    (name) => {
      expect(zenumlLanguage.isValidId(name, 'participant')).toBeUndefined();
    }
  );

  it.each([
    ['', /empty/],
    [' a', /space/],
    ['Service A', /space/],
    ['a\nb', /line break/],
    ['if', /not an unquoted participant id/],
    ['group', /not an unquoted participant id/],
    ['new', /not an unquoted participant id/],
    ['title', /not an unquoted participant id/],
    ['accTitle', /not an unquoted participant id/],
    ['123', /not an unquoted participant id/],
    ['a->b', /not an unquoted participant id/],
    ['a.b', /not an unquoted participant id/],
  ])('rejects %j as an unquoted participant id', (name, reason) => {
    expect(zenumlLanguage.isValidId(name, 'participant')).toMatch(reason);
  });

  it('quotes names with spaces or keywords via quoteId and refuses unquotable ones', () => {
    expect(zenumlLanguage.quoteId?.('Service A', 'participant')).toBe('"Service A"');
    expect(zenumlLanguage.quoteId?.('if', 'participant')).toBe('"if"');
    expect(zenumlLanguage.quoteId?.('title', 'participant')).toBe('"title"');
    expect(zenumlLanguage.quoteId?.('', 'participant')).toBeUndefined();
    expect(zenumlLanguage.quoteId?.('   ', 'participant')).toBeUndefined();
    expect(zenumlLanguage.quoteId?.('a"b', 'participant')).toBeUndefined();
    expect(zenumlLanguage.quoteId?.('a\\b', 'participant')).toBeUndefined();
    expect(zenumlLanguage.quoteId?.('a\nb', 'participant')).toBeUndefined();
  });

  it('round-trips renaming both unquoted `Alice` and quoted `"Service A"`', () => {
    const src = [
      'zenuml',
      '  @Actor Alice',
      '  @Database "Service A"',
      '  Alice->"Service A": ping',
      '  "Service A".check() {',
      '    return ok',
      '  }',
    ].join('\n');

    const renameAll = (text: string, from: string, to: string): string => {
      const parsed = parseZenuml(text, { keepTokens: true });
      const hits = parsed.symbols.filter((s) => s.kind === 'participant' && s.name === from);
      expect(hits.length).toBeGreaterThan(1);
      let out = text;
      for (const h of [...hits].sort((a, b) => b.range.start - a.range.start)) {
        const raw = text.slice(h.range.start, h.range.end);
        const isQuoted = raw.startsWith('"') && raw.endsWith('"');
        const replacement = isQuoted
          ? `"${to}"`
          : zenumlLanguage.isValidId(to) === undefined
            ? to
            : zenumlLanguage.quoteId!(to)!;
        out = out.slice(0, h.range.start) + replacement + out.slice(h.range.end);
      }
      return out;
    };

    const renamedAlice = renameAll(src, 'Alice', 'renamedZq7');
    expect(parseZenuml(renamedAlice).diagnostics).toEqual([]);
    expect(parseZenuml(renamedAlice).model.participants.map((p) => p.id)).toEqual([
      'renamedZq7',
      'Service A',
    ]);
    expect(renameAll(renamedAlice, 'renamedZq7', 'Alice')).toBe(src);

    const renamedQuoted = renameAll(src, 'Service A', 'renamedZq7');
    expect(parseZenuml(renamedQuoted).diagnostics).toEqual([]);
    expect(parseZenuml(renamedQuoted).model.participants.map((p) => p.id)).toEqual([
      'Alice',
      'renamedZq7',
    ]);
    expect(renameAll(renamedQuoted, 'renamedZq7', 'Service A')).toBe(src);

    const aliceToSpaced = renameAll(src, 'Alice', 'Client App');
    expect(parseZenuml(aliceToSpaced).diagnostics).toEqual([]);
    expect(parseZenuml(aliceToSpaced).model.participants.map((p) => p.id)).toEqual([
      'Client App',
      'Service A',
    ]);
  });
});

describe('zenuml language facet: completions', () => {
  it('offers only `zenuml` on empty input or partial header', () => {
    const empty = completeAt('|');
    expect(empty.map((i) => i.label)).toEqual(['zenuml']);
    expect(empty[0]!.range).toEqual({ start: 0, end: 0 });
    expect(empty[0]!.documentation).toBe(zenumlDocs[T.Header]);

    const partial = completeAt('zen|');
    expect(partial.map((i) => i.label)).toEqual(['zenuml']);
    expect(partial[0]!.range).toEqual({ start: 0, end: 3 });
  });

  it('offers statement keywords, annotators and participants inside a body', () => {
    const items = completeAt('zenuml\n  @Actor Alice\n  "Service A"\n  |');
    const labels = items.map((i) => i.label);
    expect(labels).toEqual(
      expect.arrayContaining(['title', 'group', 'if', 'try', 'while', 'return', '@Actor', 'Alice'])
    );
    expect(labels).not.toContain('zenuml');
    expect(labels).not.toContain('else');
    expect(labels).not.toContain('catch');
    expect(labels).not.toContain('finally');
    expect(items.find((i) => i.label === 'Service A')?.insertText).toBe('"Service A"');
  });

  it('offers annotators when typing `@` or partial `@ac`', () => {
    const at = completeAt('zenuml\n  @|');
    expect(at.map((i) => i.label)).toEqual(
      expect.arrayContaining(['@Actor', '@Database', '@Starter', '@return', '@EC2'])
    );
    expect(at[0]!.range).toEqual({ start: 9, end: 10 });

    const ac = completeAt('zenuml\n  @ac|');
    expect(ac.map((i) => i.label)).toEqual(['@Actor']);
    expect(ac[0]!.range).toEqual({ start: 9, end: 12 });
  });

  it('offers context-sensitive clause keywords and targets', () => {
    expect(completeAt('zenuml\n  Alice->Bob: hi\n  Alice->|').map((i) => i.label)).toEqual(
      expect.arrayContaining(['new', 'Alice', 'Bob'])
    );
    expect(completeAt('zenuml\n  if (x) {\n    A.run()\n  }\n  |').map((i) => i.label)).toContain(
      'else'
    );
    expect(completeAt('zenuml\n  try {\n    A.run()\n  }\n  |').map((i) => i.label)).toEqual(
      expect.arrayContaining(['catch', 'finally'])
    );
    expect(completeAt('zenuml\n  Alice |').map((i) => i.label)).toEqual(
      expect.arrayContaining(['as', '->', '-->'])
    );
  });

  it('offers nothing inside comments, async message text, titles or strings', () => {
    expect(completeAt('zenuml\n  // hel|lo')).toEqual([]);
    expect(completeAt('zenuml\n  Alice->Bob: hel|lo')).toEqual([]);
    expect(completeAt('zenuml\n  title My |')).toEqual([]);
    expect(completeAt('zenuml\n  "Serv|ice"')).toEqual([]);
  });
});

describe('zenuml language facet: hover', () => {
  const doc = [
    'zenuml',
    '  accTitle: Order Flow',
    '  @Starter(Client)',
    '  group Backend {',
    '    @Database <<store>> Repo as OrderDB',
    '  }',
    '  Client->Repo: fetch',
    '  if (found) {',
    '    @return Repo-->Client: ok',
    '  }',
    '  new Worker()',
  ].join('\n');

  it('shows participant metadata, group, stereotype, counts and creation', () => {
    const repo = hoverAt(doc, 'Repo as');
    expect(repo?.contents).toContain('**@Database** `Repo`');
    expect(repo?.contents).toContain('Label: `OrderDB`');
    expect(repo?.contents).toContain('Stereotype: `<<store>>`');
    expect(repo?.contents).toContain('Group: `Backend`');
    expect(repo?.contents).toContain('Explicit');
    expect(repo?.contents).toContain('Messages: 1 in, 1 out');

    const client = hoverAt(doc, 'Client->');
    expect(client?.contents).toContain('Starter');

    const worker = hoverAt(doc, 'Worker');
    expect(worker?.contents).toContain('Created by a `new` message.');
  });

  it('shows keyword, annotator and arrow docs', () => {
    expect(hoverAt(doc, 'if (')?.contents).toContain(zenumlDocs[T.If]!);
    expect(hoverAt(doc, '@Database')?.contents).toContain('database cylinder');
    expect(hoverAt(doc, '@return')?.contents).toContain('explicit dashed reply arrow');
    expect(hoverAt(doc, '-->', 1)?.contents).toContain(zenumlDocs[T.ReturnArrow]!);
    expect(hoverAt(doc, 'accTitle')?.contents).toContain(zenumlDocs[T.AccTitle]!);
    expect(hoverAt(doc, 'Order Flow')).toBeUndefined();
  });
});
