// cspell:ignore layoutgraph
// Entry of the bundle that `tala-instructions.ts` counts the instructions of (#1480, D787): run
// as `node tala.js <mode> <graphs.json> <passes>`, it lays the graphs out `passes` times. The
// counted process runs only Node and this bundle, as the render counts run only Node and
// `mermaid` (`instruction-counts.ts`).
//
// Modes: `layered` and `tala` lay out every graph of the file, `tala` as a render does (the
// default seeds, the trials, the fallback); `adapter` runs the in pass and the out pass of the
// first graph, on a result laid out once before counting starts, and `whole` lays that graph
// out with TALA.
import { readFileSync } from 'node:fs';
import { layered } from '@mermaid-js/core/layout';
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { talaEngine, toModel, toTala } from '@mermaid-js/layout-tala/adapter';
import { layout } from '@mermaid-js/layout-tala/engine';
import { newRunContext } from '@mermaid-js/layout-tala/layoutgraph';

const [mode, file = '', passes] = process.argv.slice(2);
const graphs = JSON.parse(readFileSync(file, 'utf8')) as LayoutGraph[];
const first = graphs[0] as LayoutGraph;

function passOf(name: string | undefined): () => void {
  if (name === 'layered') return () => graphs.forEach((g) => layered(g));
  if (name === 'tala') return () => graphs.forEach((g) => talaEngine(g));
  if (name === 'whole') return () => talaEngine(first);
  if (name === 'adapter') {
    const result = layout(newRunContext('bench'), toTala(first).graph, { seed: 1 });
    return () => toModel(toTala(first), result);
  }
  throw new Error(`unknown mode ${String(name)}`);
}

const pass = passOf(mode);
for (let i = 0; i < Number(passes); i++) pass();
