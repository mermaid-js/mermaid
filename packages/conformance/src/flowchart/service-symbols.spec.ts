import { describe, expect, it } from 'vitest';
import { parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';
import type { FlowSubgraph } from '@mermaid-js/diagram-flowchart/testing';
import type { AstNode, Range, SymbolOccurrence } from '@mermaid-js/core/parser-kit';
import { createLanguageService } from '@mermaid-js/language-service';
import type { DocumentSnapshot } from '@mermaid-js/language-service';
import { readElsewhere, symbolsV12 } from '../symbols-capture.ts';
import { symbolsCapture } from './symbols-capture.ts';
import type { FlowchartSymbols } from './symbols-capture.ts';
import { resolveCorpus } from '../corpus.ts';
import { parity } from './suite.ts';

/**
 * R-PARSE-5's oracle expectations (symbols.spec.ts) re-run through the language service
 * (D99 suite 2, R-LANG-1): definition, references and folding ranges asked at the places the
 * parse output records, checked against the mermaid v12 model over the parity corpus:
 * - every v12 vertex and class resolves to exactly one definition, holding its name, and
 *   references from any of its occurrences give the same list, with that definition in it;
 *   a name resolving to a `def` occurrence in the node namespace is a v12 vertex or subgraph
 *   (a name only mentioned, as in `click B` for no vertex B, resolves to its first mention);
 * - every named v12 subgraph's definition is on one of its own `subgraph` lines, also one
 *   written quoted (`subgraph "One"`), whose definition is the text between the quotes (#199).
 * - each multi-line v12 subgraph body is a `subgraph` fold range, and each member vertex has
 *   a reference inside one of its bodies.
 */

/** Subgraph ids written quoted (`subgraph "One"`, markdown strings) in the corpus that resolve (#199). */
// 15 since #285, whose harvest recovered `flow-md-string.spec.js#2` (`"One"`, "`**Two**`").
const QUOTED_RESOLVED = 15;

const text = (doc: DocumentSnapshot, r: Range) => doc.text.slice(r.start, r.end);
const inside = (r: Range, outer: Range) => outer.start <= r.start && r.end <= outer.end;

function subgraphBodies(nodes: readonly AstNode[], into = new Map<string, Range[]>()) {
  for (const n of nodes) {
    if (n.type === 'Subgraph') {
      const sg = n as FlowSubgraph;
      into.set(sg.name, [...(into.get(sg.name) ?? []), sg.range]);
    }
    if (n.children) subgraphBodies(n.children, into);
  }
  return into;
}

describe('flowchart definition, references and folding through the service match v12', () => {
  it('over the parity corpus', async () => {
    const v12 = symbolsV12<FlowchartSymbols>('flowchart');
    const service = createLanguageService();
    await service.preload({ types: ['flowchart'] });
    const problems: string[] = [];
    let checked = 0;
    let quotedResolved = 0;
    for await (const item of resolveCorpus({}, [...parity])) {
      const read = await v12.read(item);
      if (!read) continue;
      const doc = service.update(`corpus:///${item.id}`, item.source);
      if (doc.facet?.id !== 'flowchart') continue;
      if (doc.diagnostics().some((d) => d.severity === 'error')) continue;
      checked++;
      // Where to put the cursor on an occurrence: inside the quotes of a quoted one.
      const probe = (r: Range) =>
        r.start + (/^(?:"`|"|`)/.exec(doc.text.slice(r.start, r.end))?.[0].length ?? 0);
      const fail = (what: string): undefined => {
        problems.push(`${item.id}: ${what}`);
      };
      const model = read.model;
      // Where to ask: the parse output's own occurrences (R-PARSE-5 checks those directly).
      const parsed = parseFlowchart(item.source);
      const occurrences = (name: string, kinds: readonly string[]): SymbolOccurrence[] =>
        parsed.symbols.filter((s) => s.name === name && kinds.includes(s.kind));

      /** The single definition and the references of `name`, asked at each occurrence. */
      const resolve = (name: string, kinds: readonly string[]): Range | undefined => {
        const at = occurrences(name, kinds);
        if (at.length === 0) return (fail(`${kinds[0]} ${name} has no occurrence`), undefined);
        const defs = new Set<string>();
        const refLists = new Set<string>();
        let def: Range | undefined;
        for (const o of at) {
          const d = doc.definition(probe(o.range));
          if (!d || text(doc, d) !== name) return fail(`${name}: definition ${d && text(doc, d)}`);
          defs.add(`${d.start}:${d.end}`);
          def = d;
          const refs = doc.references(probe(o.range));
          if (refs.some((r) => text(doc, r) !== name)) fail(`${name}: a reference is not ${name}`);
          refLists.add(JSON.stringify(refs));
        }
        if (defs.size !== 1) fail(`${name}: ${defs.size} definitions`);
        if (refLists.size !== 1) fail(`${name}: references differ by occurrence`);
        const refs = doc.references(probe(at[0]!.range));
        if (!refs.some((r) => r.start === def!.start)) fail(`${name}: definition not referenced`);
        if (at.some((o) => text(doc, o.range) !== name)) quotedResolved++;
        return def;
      };

      const NODE = ['node', 'subgraph'];
      const vertices = new Set(model.vertices.map((v) => v.id));
      const subgraphIds = new Set(model.subGraphs.map((s) => s.id));
      for (const v of vertices) resolve(v, NODE);
      for (const c of model.classes) resolve(c.id, ['class']);
      const defStarts = new Set(
        parsed.symbols.filter((x) => x.role === 'def').map((x) => probe(x.range))
      );
      for (const s of parsed.symbols.filter((x) => NODE.includes(x.kind))) {
        if (vertices.has(s.name) || subgraphIds.has(s.name)) continue;
        const d = doc.definition(probe(s.range));
        if (d && defStarts.has(d.start)) fail(`${s.name} is defined but is no v12 vertex`);
      }

      const bodies = subgraphBodies(parsed.ast.children);
      const folds = doc.foldingRanges().filter((f) => f.kind === 'subgraph');
      for (const s of model.subGraphs) {
        const mine = bodies.get(s.id) ?? [];
        if (mine.length === 0) {
          fail(`subgraph ${s.id} has no AST node`);
          continue;
        }
        const written = occurrences(s.id, ['subgraph']).map((o) => text(doc, o.range));
        const quoted = (w: string) => [`"${s.id}"`, `\`${s.id}\``, `"\`${s.id}\`"`].includes(w);
        if (!written.every((w) => w === s.id || quoted(w)))
          fail(`subgraph ${s.id} written ${written.join(' ')}`);
        else if (!/^subGraph\d+$/.test(s.id)) {
          const def = resolve(s.id, ['subgraph', 'node']);
          if (
            def &&
            !mine.some((b) => inside(def, b) && !/[\r\n]/.test(doc.text.slice(b.start, def.start)))
          )
            fail(`subgraph ${s.id}: definition is not on its subgraph line`);
        }
        const regions = mine.map((b) => {
          if (!/[\r\n]/.test(doc.text.slice(b.start, b.end).trimEnd())) return b;
          const f = folds.find(
            (x) => x.range.start === b.start && doc.text.slice(x.range.end, b.end).trim() === ''
          );
          if (!f) fail(`subgraph ${s.id} has no fold range`);
          return f?.range ?? b;
        });
        for (const member of s.nodes) {
          if (!vertices.has(member)) continue;
          const at = occurrences(member, NODE)[0];
          const refs = at ? doc.references(probe(at.range)) : [];
          if (!refs.some((r) => regions.some((g) => inside(r, g))))
            fail(`member ${member} of ${s.id} has no reference in its fold range`);
        }
      }
    }
    expect(checked).toBeGreaterThan(600);
    // Names written quoted somewhere that resolved above (#199); a change means coverage moved.
    expect(quotedResolved).toBe(QUOTED_RESOLVED);
    // Its own parity suite holds every source v12 reads as flowchart: no other corpus does.
    expect(readElsewhere('flowchart', symbolsCapture)).toEqual([]);
    expect(problems).toEqual([]);
  }, 180_000);
});
