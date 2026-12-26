/**
 * D313: core's chunking is stable. A new lazily loaded diagram grows core (R-PERF-8) by its
 * registry row only, whichever core subpaths it imports, because the build bundles every module
 * core shares with lazy chunks into one chunk (`stable-chunks.ts`).
 * Without that, esbuild gives each set of lazy importers its own shared chunk, and a diagram
 * that imports one more combination of `svg`, `text`, `layout` or `parser-kit` re-splits core.
 *
 * Each case registers one stub diagram, as a port does: it adds a lazily loaded row for a
 * made-up type at the end of the generated registry. The stubs import different core subpaths.
 *
 * Spec #414 (D331, D322): a diagram's theme table is plain data on its plugin, loaded with its
 * chunk, so a themed stub grows core by its row only too. Its control imports the same table
 * statically, as core held each type's variables before, and grows core by the table.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, type Plugin } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Bundle } from './build.ts';
import { benchDefine, bundle } from './build.ts';
import { stableCorePlan } from './stable-chunks.ts';
import type { SizedFile } from './report.ts';
import { chunkOf, closureSize, flowchartClosureSize } from './size-budget.ts';

/**
 * Core growth for one more lazy diagram, gzip bytes: its registry row (measured at 22–35 B) plus
 * minifier-name noise. One more shared chunk costs about 300–450 B.
 */
const ROW_ALLOWANCE = 64;
/**
 * Loaded growth for a stub that imports only `@mermaid-js/core/parser-kit`, gzip bytes. The stub
 * can split modules otherwise shared by the first-party parsers into a separate chunk.
 */
const PARSER_KIT_LOADED_ALLOWANCE = 240;

const ENTRY = fileURLToPath(new URL('../../mermaid/src/cdn.ts', import.meta.url));
const REGISTRY = fileURLToPath(
  new URL('../../mermaid/src/generated/registry.gen.ts', import.meta.url)
);
/** The end of the registry's row list, where the stub's row goes. */
const ROWS_END = /^\];$/m;

const STUBS = {
  'svg and text, no layout': new URL('./__fixtures__/stub-diagram/svg-text.ts', import.meta.url),
  'svg only': new URL('./__fixtures__/stub-diagram/svg.ts', import.meta.url),
  'text only': new URL('./__fixtures__/stub-diagram/text.ts', import.meta.url),
  // Without D313 this separates line hops from the registry in the initial closure.
  'line hops only': new URL('./__fixtures__/stub-diagram/hops.ts', import.meta.url),
  'layout only': new URL('./__fixtures__/stub-diagram/layout.ts', import.meta.url),
  'parser-kit only': new URL('./__fixtures__/stub-diagram/parser.ts', import.meta.url),
  'a theme table': new URL('./__fixtures__/stub-diagram/themed.ts', import.meta.url),
};
type Stub = keyof typeof STUBS;

/**
 * Registers `stub` as a lazily loaded first-party diagram, `stub-beta`, after the last row.
 * `inCore` imports it statically instead, into core's closure (the control for a theme table).
 */
function registerStub(stub: URL, inCore = false): Plugin {
  return {
    name: 'register-stub-diagram',
    setup(b) {
      b.onLoad({ filter: /registry\.gen\.ts$/ }, () => {
        const source = readFileSync(REGISTRY, 'utf8');
        if (!ROWS_END.test(source)) throw new Error('no end of the registry rows to add to');
        const path = JSON.stringify(fileURLToPath(stub));
        const load = inCore
          ? `() => Promise.resolve(stubInCore)`
          : `() => import(${path}).then((m) => m.stub)`;
        const row =
          `{ type: 'stub', pattern: /^\\s*stub-beta(?:\\s|$)/, id: 'stub', formats: ['svg'], ` +
          `load: ${load} },`;
        const head = inCore ? `import { stub as stubInCore } from ${path};\n` : '';
        return { contents: head + source.replace(ROWS_END, () => `  ${row}\n];`), loader: 'ts' };
      });
    },
  };
}

const CHUNK_FILE = /^([\w.-]+-)([A-Z0-9]{8})(\.js)$/;
const CHUNK_REF = /(?<=\/)[\w.-]+-[A-Z0-9]{8}\.js/g;

/**
 * Returns a gzip-9 closure sizer for `b` that replaces each emitted content-hashed chunk basename
 * with a deterministic hash of its identity (`entryPoint` or sorted `inputs`), caching per-file
 * sizes across closures so unrelated lazy-diagram edits and cascading shared-chunk re-hashes
 * cannot move the row-growth gate (#9155).
 */
function normalizedGzipper(b: Bundle): (files: readonly SizedFile[]) => number {
  const names = new Map<string, string>();
  for (const [relPath, node] of Object.entries(b.graph)) {
    const file = basename(relPath);
    const match = CHUNK_FILE.exec(file);
    if (!match) continue;
    const identity = node.entryPoint
      ? `entry:${node.entryPoint}`
      : `inputs:${[...node.inputs].sort().join('\0')}`;
    const hash = createHash('sha256').update(identity).digest('hex').slice(0, 8).toUpperCase();
    names.set(file, `${match[1]}${hash}${match[3]}`);
  }
  const cache = new Map<string, number>();
  const sizeOfFile = (path: string): number => {
    let gz = cache.get(path);
    if (gz === undefined) {
      const code = readFileSync(join(b.outdir, path), 'utf8').replace(
        CHUNK_REF,
        (match) => names.get(match) ?? match
      );
      gz = gzipSync(Buffer.from(code, 'utf8'), { level: 9 }).length;
      cache.set(path, gz);
    }
    return gz;
  };
  return (files) => files.reduce((sum, f) => sum + sizeOfFile(f.path), 0);
}

interface Measured {
  bundle: Bundle;
  core: number;
  files: number;
  loaded: number;
}

async function measure(
  stableCore: boolean,
  stub?: URL,
  inCore = false,
  extraPlugins: readonly Plugin[] = []
): Promise<Measured> {
  const b = await bundle({
    entry: ENTRY,
    outdir: mkdtempSync(join(tmpdir(), 'mermaid-chunks-')),
    bench: false,
    plugins: [...extraPlugins, ...(stub ? [registerStub(stub, inCore)] : [])],
    stableCore,
  });
  const core = closureSize(b);
  const gzipOf = normalizedGzipper(b);
  return {
    bundle: b,
    core: gzipOf(core.files),
    files: core.files.length,
    loaded: gzipOf(flowchartClosureSize(b).files),
  };
}

/** Output files in the entry's static closure, entry first. */
const coreFiles = (m: Measured): string[] => closureSize(m.bundle).files.map((f) => f.path);

/** Source modules in the entry's static closure. */
const coreModules = (m: Measured): string[] =>
  coreFiles(m)
    .flatMap((f) => m.bundle.graph[f]!.inputs)
    .sort();

/** The diagram packages whose lazily loaded entry reaches output file `target` statically. */
function diagramsLoading(m: Measured, target: string): string[] {
  const reaches = (path: string, seen = new Set<string>()): boolean => {
    if (path === target) return true;
    if (seen.has(path)) return false;
    seen.add(path);
    const imports = m.bundle.graph[path]?.imports ?? [];
    return imports.some((i) => i.kind === 'static' && reaches(i.path, seen));
  };
  const types = Object.entries(m.bundle.graph).flatMap(([path, f]) => {
    const type = /diagram-([\w-]+)\//.exec(f.entryPoint ?? '')?.[1];
    return type && reaches(path) ? [type] : [];
  });
  return [...new Set(types)].sort();
}

const stubs = Object.keys(STUBS) as Stub[];
let stable: Measured;
let plain: Measured;
const withStub = {} as Record<Stub, { stable: Measured; plain: Measured }>;
let themedInCore: Measured;

beforeAll(async () => {
  [stable, plain, themedInCore] = await Promise.all([
    measure(true),
    measure(false),
    measure(true, STUBS['a theme table'], true),
  ]);
  await Promise.all(
    stubs.map(async (s) => {
      const [st, pl] = await Promise.all([measure(true, STUBS[s]), measure(false, STUBS[s])]);
      withStub[s] = { stable: st, plain: pl };
    })
  );
}, 180_000);

describe('stable core chunking (D313, R-PERF-8)', () => {
  it('loads core as the entry and one shared chunk', () => {
    expect(stable.files).toBe(2);
    expect(plain.files).toBeGreaterThan(2);
  });

  it('does not use a helper already shared with core to pull in a lazy parser', async () => {
    // Older benchmark bases import SVG and text from core. Model that graph with the stubs
    // so the test needs neither git history nor a particular checkout of the base.
    const main = realpathSync(STUBS['svg and text, no layout']);
    const svg = realpathSync(STUBS['svg only']);
    const text = realpathSync(STUBS['text only']);
    const parser = realpathSync(STUBS['parser-kit only']);
    const workingDir = fileURLToPath(new URL('../../../', import.meta.url));
    const { metafile } = await build({
      absWorkingDir: workingDir,
      entryPoints: [main, svg, text, parser],
      outdir: 'out',
      write: false,
      bundle: true,
      splitting: true,
      format: 'esm',
      conditions: ['mermaid-source'],
      define: benchDefine(false),
      metafile: true,
    });
    const plan = stableCorePlan(metafile, workingDir, main);
    const parserKit = realpathSync(new URL('../../core/src/parser-kit/index.ts', import.meta.url));
    expect(plan.anchored.get(parser)).toContain(parserKit);
    for (const root of [svg, text]) {
      expect(plan.anchored.get(root)).toEqual(plan.shared);
    }
  });

  it('moves no module into or out of core, only between its files', () => {
    expect(coreModules(stable)).toEqual(coreModules(plain));
  });

  // D280, D533, R-LAYOUT-8: `mermaid` loads the `tree` and `swimlane` engines lazily; none of them
  // may reach core. (`grid` moved out of core to `@mermaid-js/layout-grid` in D914; checked in
  // `max-size.spec.ts`.)
  it.each(['tree', 'swimlane'])(
    'keeps the %s engine out of core, in a lazy chunk of its own',
    (e) => {
      const isEngine = (input: string) => input.includes(`core/src/layout/${e}/`);
      expect(coreModules(stable).filter(isEngine)).toEqual([]);
      const files = Object.entries(stable.bundle.graph).filter(([, f]) => f.inputs.some(isEngine));
      expect(files).toHaveLength(1);
      const [path, file] = files[0]!;
      expect(coreFiles(stable)).not.toContain(path);
      expect(file.inputs.every(isEngine)).toBe(true);
    }
  );

  // D672: line hops' code is part of core (D537 had it in a lazy chunk), so `renderSync` draws
  // them with nothing to preload. The shared key is off by default (D689).
  it('keeps the line-hop code in core', () => {
    const isHops = (input: string) => input.includes('core/src/layout/hops/');
    expect(coreModules(stable).filter(isHops).length).toBeGreaterThan(0);
  });

  // D326, D327: `compass` too, and any graph type may select it.
  it('keeps the compass engine out of core, in a lazy chunk of its own', () => {
    const isCompass = (input: string) => input.includes('core/src/layout/compass/');
    expect(coreModules(stable).filter(isCompass)).toEqual([]);
    const files = Object.entries(stable.bundle.graph).filter(([, f]) => f.inputs.some(isCompass));
    expect(files).toHaveLength(1);
    const [path, file] = files[0]!;
    expect(coreFiles(stable)).not.toContain(path);
    expect(file.inputs.every(isCompass)).toBe(true);
  });

  // D718 (D557): honouring named sides under `layered` is a core subpath of its own, which only
  // architecture, whose edges name sides, loads; flowchart's closure (R-PERF-1) does not carry it.
  it('keeps the named-side redraw out of core, loaded by architecture only', () => {
    const isSides = (input: string) => input.endsWith('core/src/layout/layered/sides.ts');
    expect(coreModules(stable).filter(isSides)).toEqual([]);
    const files = Object.entries(stable.bundle.graph).filter(([, f]) => f.inputs.some(isSides));
    expect(files).toHaveLength(1);
    const [path] = files[0]!;
    expect(coreFiles(stable)).not.toContain(path);
    expect(diagramsLoading(stable, path)).toEqual(['architecture']);
  });

  // D966: a flowchart without notes loads none of their code (R-PERF-1).
  it('keeps the notes of flowcharts out of core and out of the flowchart chunks', () => {
    const isNotes = (input: string) =>
      /(?:core\/src\/layout\/layered\/beside|diagram-flowchart\/src\/(?:\w+\/)?notes)\.ts$/.test(
        input
      );
    const loaded = flowchartClosureSize(stable.bundle).files.map((f) => f.path);
    const files = Object.entries(stable.bundle.graph).filter(([, f]) => f.inputs.some(isNotes));
    expect(files.flatMap(([, f]) => f.inputs.filter(isNotes))).toHaveLength(4);
    for (const [path] of files) expect(loaded).not.toContain(path);
  });

  // #818 (D559): `@mermaid-js/shared/parser/common-values` is lazy, out of core, and loaded by the
  // diagrams ported from a langium grammar, by kanban, for its `accTitle` and `accDescr`
  // (D742), and by json for the same statements (#1519), and by no other diagram. Kanban loads no `@mermaid-js/shared/parser/rule`, so esbuild
  // gives the readers a chunk of their own.
  it('keeps the common.langium value readers lazy, in a chunk of their own', () => {
    const isValues = (input: string) => input.endsWith('shared/src/parser/common-values.ts');
    expect(coreModules(stable).filter(isValues)).toEqual([]);
    const files = Object.entries(stable.bundle.graph).filter(([, f]) => f.inputs.some(isValues));
    expect(files).toHaveLength(1);
    const [path, file] = files[0]!;
    expect(coreFiles(stable)).not.toContain(path);
    expect(file.inputs).toEqual(['packages/shared/src/parser/common-values.ts']);
    expect(diagramsLoading(stable, path)).toEqual(
      [
        'architecture',
        'cynefin',
        'eventmodeling',
        'gitgraph',
        'info',
        'json',
        'kanban',
        'packet',
        'pie',
        'radar',
        'railroad',
        'treemap',
        'treeview',
        // Venn reads `isMarkdownString` from it (#1368).
        'venn',
        'wardley',
        // ZenUML reads `accTitle` and `accDescr` from it.
        'zenuml',
      ].sort()
    );
  });

  it.each(stubs)('grows core by the registry row only for one more lazy diagram (%s)', (s) => {
    const { stable: next } = withStub[s];
    expect(next.files, 'core files').toBe(stable.files);
    expect(next.core - stable.core, 'core growth, gzip bytes').toBeLessThanOrEqual(ROW_ALLOWANCE);
    expect(next.loaded - stable.loaded, 'loaded growth, gzip bytes').toBeLessThanOrEqual(
      s === 'parser-kit only' ? PARSER_KIT_LOADED_ALLOWANCE : ROW_ALLOWANCE
    );
  });

  // Otherwise the theme-table case would pass with the table in core and guard nothing.
  it('grows core by the table when the themed stub is in core (the control, spec #414)', () => {
    const lazy = withStub['a theme table'].stable;
    expect(themedInCore.core - stable.core, 'core growth, gzip bytes').toBeGreaterThan(
      ROW_ALLOWANCE
    );
    expect(themedInCore.core).toBeGreaterThan(lazy.core);
  });

  // Otherwise the cases above would pass without the fix and guard nothing.
  it('re-splits core without it, for some stub', () => {
    const grown = stubs.filter((s) => {
      const { plain: next } = withStub[s];
      return next.files > plain.files && next.core - plain.core > ROW_ALLOWANCE;
    });
    expect(grown.length).toBeGreaterThan(0);
  });

  // #9155: an unrelated change to a lazy diagram changes its chunk hash in `index.js`, which
  // previously moved core and loaded growth by a few gzip bytes.
  it('keeps row growth identical when an unrelated lazy diagram changes its chunk hash (#9155)', async () => {
    const perturb: Plugin = {
      name: 'perturb-treemap-chunk',
      setup(b) {
        b.onLoad({ filter: /diagram-treemap[\\/]src[\\/]plugin\.ts$/ }, (args) => {
          const source = readFileSync(args.path, 'utf8');
          if (!source.includes("id: 'treemap'")) {
            throw new Error('expected treemap plugin id literal to perturb');
          }
          return {
            contents: source.replace("id: 'treemap'", "id: 'treemap-hash-drift'"),
            loader: 'ts',
          };
        });
      },
    };
    const stubKey: Stub = 'svg and text, no layout';
    const [perturbedBase, perturbedStub] = await Promise.all([
      measure(true, undefined, false, [perturb]),
      measure(true, STUBS[stubKey], false, [perturb]),
    ]);
    const treemapEntry = 'packages/diagram-treemap/src/index.ts';
    expect(chunkOf(perturbedBase.bundle, treemapEntry)).not.toBe(
      chunkOf(stable.bundle, treemapEntry)
    );
    expect(perturbedBase.core).toBe(stable.core);
    expect(perturbedBase.loaded).toBe(stable.loaded);
    const baselineStub = withStub[stubKey].stable;
    expect(perturbedStub.core - perturbedBase.core).toBe(baselineStub.core - stable.core);
    expect(perturbedStub.loaded - perturbedBase.loaded).toBe(baselineStub.loaded - stable.loaded);
  }, 60_000);
});
