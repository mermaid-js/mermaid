import { describe, expect, it } from 'vitest';
import { parseTreeView } from '@mermaid-js/diagram-treeview/testing';
import type { TreeViewNodeNode } from '@mermaid-js/diagram-treeview/testing';
import type { Range } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { fileURLToPath } from 'node:url';
import { modelDivergenceIds } from '../divergences.ts';
import { symbolsV12 } from '../symbols-capture.ts';
import type { TreeViewSymbols } from './symbols-capture.ts';
import { DIVERGENCES_DIR } from '../registry.ts';
import { treeViewGateCorpus } from './corpus.ts';

/**
 * The oracle expectations re-run through the language service for treeView (language.md step 8,
 * D99 suite 2, R-LANG-1, #576), as `treemap/service-symbols.spec.ts` does for treemap:
 * definition, references and folding asked at the places the parse output records, checked
 * against the mermaid v12 DB over the treeView gate corpus (D487):
 * - v12's nodes, depth first, are the parser's `node` definitions in source order, by name, and
 *   each resolves to itself alone: its definition is its own name, its only reference itself
 *   (names repeat, and each node is a symbol of its own);
 * - each v12 node with nodes under it, written over several lines, has a `node` fold from its
 *   name to the end of its last descendant (v12's depths decide which nodes are under it), and
 *   a multi-line v12 `accDescr` an `accDescr` fold.
 *
 * The service loads the facet through the generated registry row (treeView's manifest
 * `language` entry, #577).
 *
 * Sources with a listed model divergence (`divergences/`: a `#name;` kept as written, D561) are
 * left out: their names differ from v12's by design.
 */
const DIVERGENT = modelDivergenceIds(fileURLToPath(DIVERGENCES_DIR));
const service = createLanguageService();
await service.preload({ types: ['treeView'] });
const text = (doc: DocumentSnapshot, r: Range) => doc.text.slice(r.start, r.end);

describe('treeView definition, references and folding through the service match v12', () => {
  it('over the gate corpus', async () => {
    const v12 = symbolsV12<TreeViewSymbols>('treeView');
    const problems: string[] = [];
    let checked = 0;
    let nodes = 0;
    let folds = 0;
    let unnamed = 0;
    for (const item of await treeViewGateCorpus()) {
      if (DIVERGENT.has(item.id)) continue;
      const read = await v12.read(item);
      if (!read) continue;
      const doc = service.update(`corpus:///${item.id}`, item.source);
      if (doc.facet?.id !== 'treeView') continue;
      if (doc.diagnostics().some((d) => d.severity === 'error')) continue;
      checked++;
      const fail = (what: string) => problems.push(`${item.id}: ${what}`);
      const rows = read.model.rows;
      const parsed = parseTreeView(item.source);
      const defs = parsed.symbols.filter((s) => s.kind === 'node');
      const astNodes = parsed.ast.children.filter((n): n is TreeViewNodeNode => n.type === 'Node');
      if (defs.length !== rows.length || astNodes.length !== rows.length) {
        fail(`${rows.length} v12 nodes, ${defs.length} node symbols, ${astNodes.length} nodes`);
        continue;
      }
      const folding = doc.foldingRanges();
      rows.forEach(([depth, name], i) => {
        nodes++;
        const s = defs[i]!;
        if (s.name !== name || s.role !== 'def') fail(`node ${i}: ${s.role} ${s.name} for ${name}`);
        // The occurrence is the name inside its quotes, without a directory's `/`. A name not
        // written as v12 reads it (an entity placeholder) or empty is no occurrence at all.
        const inside = astNodes[i]!;
        const own = doc.definition(s.range.start + (/^["']/.test(text(doc, s.range)) ? 1 : 0));
        const written = text(doc, s.range).replace(/^(["'])(.*)\1$/s, '$2');
        if (name === '' || (written !== name && written !== `${name}/`)) {
          unnamed++;
          if (own) fail(`node ${name}: written otherwise, but it has a definition`);
        } else {
          if (!own || text(doc, own) !== name)
            fail(`node ${name}: definition ${JSON.stringify(own)}`);
          const refs = doc.references(own?.start ?? s.range.start);
          if (refs.length !== 1 || refs[0]?.start !== own?.start)
            fail(`node ${name}: ${refs.length} references`);
        }
        // Its subtree: the rows after it that v12 placed deeper.
        let last = i;
        while ((rows[last + 1]?.[0] ?? -1) > depth) last++;
        if (last === i) return;
        const range = { start: inside.range.start, end: astNodes[last]!.range.end };
        if (!/[\r\n]/.test(text(doc, range))) return;
        folds++;
        if (
          !folding.some(
            (f) => f.kind === 'node' && f.range.start === range.start && f.range.end === range.end
          )
        )
          fail(`the node ${name} has no fold over its subtree`);
      });
      const accDescr = read.model.accDescr;
      if (/[\r\n]/.test(accDescr) && !folding.some((f) => f.kind === 'accDescr'))
        fail('a multi-line accDescr has no fold range');
    }
    process.stdout.write(
      `treeView service symbols: ${checked} sources, ${nodes} nodes, ${folds} folds, ${unnamed} written otherwise\n`
    );
    expect(checked).toBeGreaterThan(500);
    expect(nodes).toBeGreaterThan(2000);
    expect(folds).toBeGreaterThan(500);
    // Entity placeholders and empty names, each also CRLF and commented.
    expect(unnamed).toBeLessThan(60);
    expect(problems).toEqual([]);
  }, 300_000);
});
