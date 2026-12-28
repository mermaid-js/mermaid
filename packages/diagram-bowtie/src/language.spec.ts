import { describe, expect, it } from 'vitest';
import { bowtieFixture } from './bowtie.fixtures.ts';
import { language } from './language.ts';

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

  it('offers declared identifiers at an unfinished path reference', () => {
    const text = `${bowtieFixture()}\nthreatPath T --> `;
    const result = language.parse(text, { keepTokens: true, probe: text.length });
    const items = language.completions(result.probe!, { text, result });
    expect(items.map((item) => item.label)).toContain('TOP');
  });

  it('does not offer keywords inside the accessible description', () => {
    const text = bowtieFixture();
    const offset = text.indexOf('A supplied') + 4;
    const result = language.parse(text, { keepTokens: true, probe: offset });
    expect(language.completions(result.probe!, { text, result })).toEqual([]);
  });
});
