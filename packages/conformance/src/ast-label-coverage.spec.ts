/**
 * Cross-diagram AST label coverage gate (D887, R-PARSE-8, R-LANG-6).
 *
 * Dynamically iterates every first-party diagram with a language facet: renders its
 * `goldens/<id>/labelOf/*.mmd` fixtures through `createMermaid()`, extracts every rendered
 * `[data-ast]` id from the SVG, and checks that `DocumentSnapshot.labelOf(id)` resolves
 * editable label spans for the rendered elements. Any future diagram added to
 * `firstPartyFacets` is checked automatically.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMermaid } from 'mermaid';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { goldenCases, readFixture } from '@mermaid-js/language-service/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from './index.ts';

const GOLDENS_ROOT = join(REPO_ROOT, 'packages/language-service/goldens');

/**
 * First-party diagrams whose syntax has no non-identifier editable labels (every name is a
 * cross-referenced symbol handled by `rename` instead of `labelOf`, D887).
 */
const NO_EDITABLE_LABELS: ReadonlySet<string> = new Set(['sankey']);

/**
 * First-party diagrams whose editable label(s) exist on the AST (e.g. `title`) but whose
 * renderer draws no `[data-ast]` element for them.
 */
const NO_RENDERED_LABEL_AST: ReadonlySet<string> = new Set(['sankey', 'info']);

const unescapeAttr = (s: string): string =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

function renderedAstIds(svg: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const re = /\bdata-ast="([^"]+)"/g;
  for (let m = re.exec(svg); m !== null; m = re.exec(svg)) {
    const id = unescapeAttr(m[1] ?? '');
    if (id !== '' && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

const service = createLanguageService();
const mermaid = createMermaid();
const labelCases = goldenCases(GOLDENS_ROOT).filter((c) => c.feature === 'labelOf');
const diagramIds = [...new Set(firstPartyFacets.filter((f) => f.load).map((f) => f.id))];

beforeAll(() => service.preload(), 60_000);

describe('AST label coverage across all first-party diagrams (D887)', () => {
  it.each(diagramIds)('%s resolves labelOf on rendered [data-ast] elements', async (id) => {
    const fixtures = labelCases.filter((c) => c.diagram === id);
    expect(fixtures.length).toBeGreaterThan(0);

    let totalRenderedMatches = 0;
    for (const c of fixtures) {
      const { text } = readFixture(readFileSync(c.input, 'utf8'));
      const doc = service.update(`conformance:///${id}/${c.name}.mmd`, text);
      expect(doc.diagnostics().filter((d) => d.severity === 'error')).toEqual([]);

      const rendered = await mermaid.render(`cov-${id}-${c.name}`, text);
      const astIds = renderedAstIds(rendered.svg);
      for (const astId of astIds) {
        const label = doc.labelOf(astId);
        if (!label) continue;
        totalRenderedMatches++;
        const ownerRange = doc.rangeOf(label.nodeId);
        expect(ownerRange).toBeDefined();
        if (ownerRange) {
          expect(ownerRange.start).toBeLessThanOrEqual(label.range.start);
          expect(label.range.end).toBeLessThanOrEqual(ownerRange.end);
        }
        expect(label.range.start).toBeLessThanOrEqual(label.textRange.start);
        expect(label.textRange.end).toBeLessThanOrEqual(label.range.end);
      }
    }

    if (NO_RENDERED_LABEL_AST.has(id)) {
      expect(totalRenderedMatches).toBe(0);
    } else {
      expect(totalRenderedMatches).toBeGreaterThan(0);
    }

    if (NO_EDITABLE_LABELS.has(id)) {
      const first = fixtures[0]!;
      const out = readFileSync(first.output, 'utf8').trim();
      expect(out).toBe('none');
    }
  });
});
