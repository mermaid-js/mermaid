import { describe, expect, it } from 'vitest';
import { bowtieFixture } from './bowtie.fixtures.ts';
import { language } from './language.ts';

function completions(source: string) {
  const offset = source.indexOf('|');
  expect(offset).toBeGreaterThanOrEqual(0);
  const text = source.slice(0, offset) + source.slice(offset + 1);
  const result = language.parse(text, { keepTokens: true, probe: offset });
  return { text, items: language.completions(result.probe!, { text, result }) };
}

/** Supply the parsed token and symbol at the editor position to the language facet. */
function hover(text: string, offset: number) {
  const result = language.parse(text, { keepTokens: true });
  const tokens = result.tokens!;
  const index = tokens.start.findIndex((start, i) => start <= offset && offset < tokens.end[i]!);
  const token =
    index < 0
      ? undefined
      : {
          kind: tokens.kind[index]!,
          range: { start: tokens.start[index]!, end: tokens.end[index]! },
        };
  const symbol = result.symbols.find(
    (item) => item.range.start <= offset && offset < item.range.end
  );
  return language.hover(
    { offset, ...(token ? { token } : {}), ...(symbol ? { symbol } : {}) },
    { text, result }
  );
}

describe('Bowtie language facet', () => {
  it('provides references for a stable rename without changing labels', () => {
    const text = bowtieFixture();
    const result = language.parse(text, { keepTokens: true });
    const refs = result.symbols.filter((symbol) => symbol.name === 'P');
    expect(refs.map((symbol) => symbol.role)).toEqual(['def', 'ref']);
    expect(refs.every((symbol) => text.slice(symbol.range.start, symbol.range.end) === 'P')).toBe(
      true
    );
    let renamed = text;
    for (const ref of [...refs].sort((a, b) => b.range.start - a.range.start)) {
      renamed = renamed.slice(0, ref.range.start) + 'VALIDATE' + renamed.slice(ref.range.end);
    }
    expect(language.parse(renamed, { keepTokens: true }).diagnostics).toEqual([]);
    expect(renamed).toContain('"Validate the route"');
  });

  it.each([
    ['threatPath T --> P --> TOP', 'threatPath | --> P --> TOP', 'T'],
    ['threatPath T --> P --> TOP', 'threatPath T --> | --> TOP', 'P'],
    ['threatPath T --> P --> TOP', 'threatPath T --> P --> |', 'TOP'],
    ['consequencePath TOP --> M --> C', 'consequencePath | --> M --> C', 'TOP'],
    ['consequencePath TOP --> M --> C', 'consequencePath TOP --> | --> C', 'M'],
    ['consequencePath TOP --> M --> C', 'consequencePath TOP --> M --> |', 'C'],
  ])('offers only the declared type required in %s as %s', (original, replacement, expected) => {
    const { text, items } = completions(bowtieFixture().replace(original, replacement));
    expect(items.map((item) => item.label)).toEqual([expected]);
    for (const item of items) {
      const completed =
        text.slice(0, item.range.start) + item.insertText + text.slice(item.range.end);
      expect(language.parse(completed, { keepTokens: true }).diagnostics).toEqual([]);
    }
  });

  it.each([
    ['threatPath ROUTE -->', 'threatPath | -->', 'ROUTE'],
    ['--> CHECK -->', '--> | -->', 'CHECK'],
    ['--> DELAY', '--> |', 'DELAY'],
  ])('excludes repeated and shared path identifiers for %s', (original, replacement, expected) => {
    const { items } = completions(bowtieFixture('independent').replace(original, replacement));
    expect(items.map((item) => item.label)).toEqual([expected]);
  });

  it('does not repeat a barrier already present on the unfinished path', () => {
    const { items } = completions(
      bowtieFixture().replace(
        'consequencePath TOP --> M --> C',
        'consequencePath TOP --> M --> | --> C'
      )
    );
    expect(items).toEqual([]);
  });

  it('does not offer existing identifiers in a new declaration', () => {
    const { items } = completions(`${bowtieFixture()}\nthreat |`);
    expect(items).toEqual([]);
  });

  it('replaces the entire path reference when completing its prefix', () => {
    const { text, items } = completions(
      bowtieFixture().replace('threatPath T --> P --> TOP', 'threatPath T --> P --> T|OP')
    );
    expect(items.map((item) => item.label)).toEqual(['TOP']);
    const item = items[0]!;
    expect(text.slice(item.range.start, item.range.end)).toBe('TOP');
    const completed =
      text.slice(0, item.range.start) + item.insertText + text.slice(item.range.end);
    expect(language.parse(completed, { keepTokens: true }).diagnostics).toEqual([]);
  });

  it.each(['|', 'bow|', 'bow|tie-beta'])('offers a valid starter diagram for %s', (source) => {
    const { text, items } = completions(source);
    expect(items.map((item) => item.label)).toEqual(['bowtie-beta']);
    const item = items[0]!;
    const completed =
      text.slice(0, item.range.start) + item.insertText + text.slice(item.range.end);
    expect(language.parse(completed, { keepTokens: true }).diagnostics).toEqual([]);
  });

  it('replaces the whole keyword when completing inside an existing keyword', () => {
    const { text, items } = completions(
      bowtieFixture().replace('threat T "Routing mismatch"', 'thr|eat T "Routing mismatch"')
    );
    const item = items.find((entry) => entry.label === 'threat')!;
    expect(text.slice(item.range.start, item.range.end)).toBe('threat');
    const completed =
      text.slice(0, item.range.start) + item.insertText + text.slice(item.range.end);
    expect(language.parse(completed, { keepTokens: true }).diagnostics).toEqual([]);
  });

  it('completes an existing header without adding sample declarations to its body', () => {
    const { text, items } = completions(bowtieFixture().replace('bowtie-beta', 'bow|tie-beta'));
    expect(items.map((item) => item.label)).toEqual(['bowtie-beta']);
    const item = items[0]!;
    expect(item.insertText).toBe('bowtie-beta ');
    const completed =
      text.slice(0, item.range.start) + item.insertText + text.slice(item.range.end);
    expect(language.parse(completed, { keepTokens: true }).diagnostics).toEqual([]);
  });

  it('does not offer keywords inside the accessible description', () => {
    const text = bowtieFixture();
    const offset = text.indexOf('A supplied') + 4;
    const result = language.parse(text, { keepTokens: true, probe: offset });
    expect(language.completions(result.probe!, { text, result })).toEqual([]);
  });

  it('identifies a barrier at both its declaration and its path reference', () => {
    const text = bowtieFixture();
    const refs = language
      .parse(text, { keepTokens: true })
      .symbols.filter((symbol) => symbol.name === 'P');
    expect(refs).toHaveLength(2);
    for (const symbol of refs) {
      expect(hover(text, symbol.range.start)).toEqual({
        range: symbol.range,
        contents: '`P`: preventiveBarrier. A supplied declaration; effectiveness is not inferred.',
      });
    }
  });

  it('documents keywords without treating title text or the end of input as a keyword', () => {
    const text = bowtieFixture();
    expect(hover(text, 2)).toEqual({
      range: { start: 0, end: 'bowtie-beta'.length },
      contents: '**`bowtie-beta`**\n\n`bowtie-beta` starts the diagram on its own line.',
    });
    const title = text.indexOf('title ');
    expect(hover(text, title + 2)?.range).toEqual({ start: title, end: title + 'title'.length });
    expect(hover(text, text.indexOf('Synthetic'))).toBeUndefined();
    expect(hover(text, text.length)).toBeUndefined();
  });

  it('does not describe an undeclared path identifier as a supplied declaration', () => {
    const text = bowtieFixture().replace('threatPath T --> P', 'threatPath T --> MISSING');
    expect(hover(text, text.indexOf('MISSING'))).toBeUndefined();
  });
});
