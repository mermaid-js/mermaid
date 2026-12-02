import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkBlockRenames, statements, symbolCases } from './symbols-capture.ts';
import { rangeInside, rangeKey } from '../text-edits.ts';
import type { Cases } from './symbols-capture.ts';
import type { BlockSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for block (language.md step 8,
 * D99 suite 2, R-LANG-1, D448, #557), checked against the mermaid v12 DB over the block corpus
 * and cases, on every source v12 accepts whose model v13 reads as v12 does:
 * - every v12 block id written in the source resolves, from each of its occurrences, to one
 *   definition, its first occurrence by offset, and references from any occurrence give the
 *   same list, all of them (`class` and `style` targets included);
 * - every v12 class (`classDef`) has a definition at its first `classDef`, and its `class`
 *   uses refer to it;
 * - each composite with an id whose body holds a block on a later line folds from its
 *   `block:` over that body;
 * - renaming each block id to a fresh one, v12 reads the new text with that id changed (in
 *   blocks, edges, edge ids, and the label of a block written without one) and nothing else;
 *   renaming it to another block's id is refused.
 *
 * v12's DB is read as captured (`symbols-capture.ts`, D863).
 *
 * The service loads the facet through the generated registry row (block's manifest `language`
 * entry, #558).
 */
const v12 = symbolsV12<string, BlockSnapshot>('block');
const service = createLanguageService();
let captured: Cases;
let cases: Cases['list'];

beforeAll(async () => {
  await service.preload({ types: ['block'] });
  captured = await symbolCases(v12);
  cases = captured.list;
}, 300_000);

describe('block symbols, folding and rename through the service match v12', () => {
  it('reads enough of the corpus', () => {
    expect(cases.length).toBeGreaterThan(200);
    expect(cases.reduce((n, c) => n + c.ids.size, 0)).toBeGreaterThan(600);
  });

  it('gives each block id one definition, its first occurrence, and all its occurrences as references', () => {
    const problems: string[] = [];
    let repeated = 0;
    for (const { id, doc, ids } of cases) {
      for (const [name, occurrences] of ids) {
        const first = [...occurrences].sort((a, b) => a.start - b.start)[0]!;
        const lists = new Set<string>();
        for (const o of occurrences) {
          const d = doc.definition(o.start);
          if (rangeKey(d) !== rangeKey(first))
            problems.push(`${id}: ${name} @${o.start}: definition ${rangeKey(d)}`);
          const refs = doc.references(o.start);
          lists.add(refs.map(rangeKey).join(' '));
          if (refs.length !== occurrences.length)
            problems.push(`${id}: ${name} @${o.start}: ${refs.length} of ${occurrences.length}`);
        }
        if (lists.size !== 1) problems.push(`${id}: ${name}: references differ by occurrence`);
        if (occurrences.length > 1) repeated++;
      }
    }
    expect(problems).toEqual([]);
    expect(repeated).toBeGreaterThan(60);
  });

  it('defines each class at its first classDef', () => {
    const problems: string[] = [];
    let classes = 0;
    for (const { id, doc, parsed, snap } of cases) {
      for (const c of snap.classes) {
        const all = parsed.symbols.filter((s) => s.kind === 'class' && s.name === c.id);
        const def = all.find((s) => s.role === 'def');
        if (!def) {
          problems.push(`${id}: class ${c.id} has no classDef occurrence`);
          continue;
        }
        classes++;
        for (const s of all) {
          const d = doc.definition(s.range.start);
          if (rangeKey(d) !== rangeKey(def.range))
            problems.push(`${id}: class ${c.id} @${s.range.start}: definition ${rangeKey(d)}`);
        }
      }
    }
    expect(problems).toEqual([]);
    expect(classes).toBeGreaterThan(8);
  });

  it('folds each composite with an id over the body on its later lines', () => {
    const problems: string[] = [];
    let folds = 0;
    for (const { id, doc, parsed } of cases) {
      const lineOf = (offset: number) => doc.text.slice(0, offset).split('\n').length;
      const ranges = doc.foldingRanges();
      if (
        ranges.some(
          (f) => f.kind !== 'composite' && f.kind !== 'frontMatter' && f.kind !== 'directive'
        )
      )
        problems.push(`${id}: a fold that is no composite`);
      for (const s of statements(parsed.ast.children)) {
        if (s.type !== 'Composite' || s.name === undefined) continue;
        const later = statements(s.children).filter(
          (b) => lineOf(b.range.start) > lineOf(s.range.start)
        );
        if (later.length === 0) continue;
        folds++;
        const f = ranges.find((x) => x.kind === 'composite' && x.range.start === s.range.start);
        if (!f) problems.push(`${id}: composite ${s.name} has no fold`);
        else
          for (const b of later)
            if (!rangeInside(b.range, f.range)) problems.push(`${id}: ${s.name}: ${b.id} outside`);
      }
    }
    expect(problems).toEqual([]);
    expect(folds).toBeGreaterThan(60);
  });

  it('renames each block id so that v12 reads the new text with only that id changed', async () => {
    const { problems, done } = await checkBlockRenames(captured, v12);
    expect(problems).toEqual([]);
    expect(done).toBeGreaterThan(600);
  }, 300_000);

  it("refuses to rename a block id to another block's id", () => {
    const problems: string[] = [];
    let refused = 0;
    for (const { id, doc, ids } of cases) {
      const names = [...ids.keys()];
      for (const [name, occurrences] of ids) {
        const other = names.find((x) => x !== name);
        if (other === undefined) continue;
        const clash = doc.rename(occurrences[0]!.start, other);
        if ('refused' in clash) refused++;
        else problems.push(`${id}: ${name}: rename to ${other} not refused`);
      }
    }
    expect(problems).toEqual([]);
    expect(refused).toBeGreaterThan(550);
  });

  it('loads the facet from the generated registry (#558)', () => {
    expect(firstPartyFacets.find((e) => e.type === 'block')?.load).toBeTypeOf('function');
    expect(service.update('x:///b', 'block\n  a b\n').facet?.id).toBe('block');
  });
});
