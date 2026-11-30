// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// The package's folders keep TALA's dependency direction (spec "Code rules for the port").
// One folder for each TALA `internal/` package and each D2 `lib/` package the engine uses,
// importing only the folders its Go package imports. This is the port of TALA's own
// `TestInternalPackageDependencies` (internal/engine/package_boundaries_test.go,
// d2 411e9ce52), as an allow-list: the table below is what each Go package's non-test files
// import at that commit, plus the edges a comment explains (a Go method that is a free function
// in the port, a spec helper that is not a `.spec.ts` file).
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = import.meta.dirname;

/**
 * Go's runtime, ported: every folder may import these, and they import nothing but each other
 * (`go-sort` and `go-rand` import `go-math`, for `bits.Len` and the high word of a product).
 */
const RUNTIME = ['go-math', 'go-rand', 'go-runtime', 'go-sort'];

/** D2's `lib/` packages that the engine uses. */
const D2_LIB: Readonly<Record<string, readonly string[]>> = {
  // Go's lib/geo imports Go's sort (`Points.GetMedian`), which is `go-sort`, part of the runtime.
  geo: [],
  label: ['geo'],
  // Go's lib/shape also imports d2's internal/geomath, only for the border tracer of d2's own
  // shapes, which TALA's shapes never reach (shape/trace.ts); it is not ported (#1477).
  shape: ['geo', 'svg'],
  svg: ['geo'],
  // d2's lib/xsort wraps Go's `slices` sorts: `go-sort`, part of the runtime.
  xsort: [],
};

/** TALA's `internal/` packages, each with the folders its Go package imports. */
const TALA: Readonly<Record<string, readonly string[]>> = {
  invariant: [],
  limits: [],
  typedpool: [],
  // Go's labelgeom imports d2's d2target, which imports lib/label; the part of d2target TALA
  // needs is ported inside labelgeom (#1478), so labelgeom imports label.
  labelgeom: ['geo', 'label'],
  nodeshape: ['geo', 'label', 'shape'],
  layoutgraph: [
    'geo',
    'label',
    'shape',
    'xsort',
    'invariant',
    'labelgeom',
    'limits',
    'nodeshape',
    'typedpool',
  ],
  graphbounds: ['geo', 'label', 'invariant', 'layoutgraph'],
  grouping: ['geo', 'label', 'shape', 'xsort', 'invariant', 'layoutgraph', 'limits'],
  proximity: ['geo', 'xsort', 'invariant', 'layoutgraph', 'limits'],
  trees: ['geo', 'label', 'xsort', 'invariant', 'layoutgraph', 'limits'],
  hierarchy: ['geo', 'label', 'shape', 'xsort', 'invariant', 'layoutgraph', 'limits', 'nodeshape'],
  labeling: ['geo', 'label', 'shape', 'layoutgraph', 'limits', 'nodeshape'],
  loops: ['geo', 'label', 'xsort', 'layoutgraph', 'nodeshape'],
  // Go's packing calls `node.Shape.IsRectangular()`, a method on a value it gets through
  // layoutgraph; in the port that method is a free function of shape/fit.ts, so packing imports
  // shape.
  packing: ['geo', 'label', 'shape', 'xsort', 'graphbounds', 'invariant', 'layoutgraph', 'limits'],
  placementcost: ['geo', 'xsort', 'layoutgraph', 'typedpool'],
  placement: [
    'geo',
    // Go's placement imports lib/label only in its tests; here a spec helper that is not a
    // `.spec.ts` file (placement/optimizer-spec-helpers.ts) imports it.
    'label',
    // Go calls `node.Shape.AspectRatio1()` (stages.go), a method on a value it gets through
    // layoutgraph; in the port it is a free function of shape/fit.ts.
    'shape',
    'xsort',
    'grouping',
    'invariant',
    'labeling',
    'layoutgraph',
    'limits',
    'loops',
    'packing',
    'placementcost',
    'proximity',
    'trees',
    'typedpool',
  ],
  // Go's quality calls `node.Shape.IsRectangular()`, a method on a value it gets through
  // layoutgraph; in the port it is a free function of shape/fit.ts, so quality imports shape.
  quality: ['geo', 'label', 'shape', 'xsort', 'labeling', 'layoutgraph', 'limits'],
  routing: [
    'geo',
    'label',
    'shape',
    'xsort',
    'graphbounds',
    'hierarchy',
    'invariant',
    'labeling',
    'layoutgraph',
    'limits',
    'loops',
    'nodeshape',
    'quality',
    'typedpool',
  ],
  engine: [
    'geo',
    'label',
    'grouping',
    'hierarchy',
    'invariant',
    'labeling',
    'layoutgraph',
    'limits',
    'loops',
    'packing',
    'placement',
    'proximity',
    'routing',
    'trees',
  ],
};

/**
 * The Mermaid side. `adapter` stands where TALA's root package stands: it may import any
 * folder, and only the package's entry files import it. `(root)` is `index.ts` and
 * `plugin.ts`.
 */
const MERMAID: Readonly<Record<string, readonly string[]>> = {
  generated: [],
  adapter: [...Object.keys(D2_LIB), ...Object.keys(TALA)],
  '(root)': ['adapter', 'generated'],
};

const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(RUNTIME.map((folder) => [folder, []])),
  ...D2_LIB,
  ...TALA,
  ...MERMAID,
};

/**
 * Edges that only a `.spec.ts` of the folder takes, as Go's `_test.go` files of the package do
 * (the table above lists non-test imports only): hierarchy's `discovery_correctness_test.go`
 * runs `trees.Preprocess` (#1469), and `grouping.AddSequences`, `loops.ComputeOffsets` and
 * `labeling.Initialize` before it (#1467).
 */
const SPEC_ONLY: Readonly<Record<string, readonly string[]>> = {
  hierarchy: ['grouping', 'labeling', 'loops', 'trees'],
  // routing's `tree_routing_test.go` lays a tree out with `trees.Preprocess` and `trees.Place`.
  routing: ['trees'],
};

/** The folders that may import Mermaid's packages: the engine works on TALA's records only. */
const MAY_IMPORT_MERMAID = new Set(['adapter', 'generated', '(root)']);

interface Import {
  readonly file: string;
  readonly folder: string;
  readonly specifier: string;
  readonly spec: boolean;
}

const folderOf = (file: string): string => {
  const [first, ...rest] = relative(SRC, file).split(sep);
  return rest.length === 0 ? '(root)' : (first as string);
};

function imports(): Import[] {
  const files = (readdirSync(SRC, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.ts'))
    .map((file) => join(SRC, file));
  return files.flatMap((file) => {
    // Comments may show an import as an example.
    const source = readFileSync(file, 'utf8')
      .replaceAll(/\/\*[\s\S]*?\*\//g, '')
      .replaceAll(/^\s*\/\/.*$/gm, '');
    const found = [...source.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)];
    return found.map((match) => ({
      file: relative(SRC, file).split(sep).join('/'),
      folder: folderOf(file),
      specifier: match[1] as string,
      spec: file.endsWith('.spec.ts'),
    }));
  });
}

const all = imports();
const folders = [...new Set(all.map((i) => i.folder))].sort();

describe('package boundaries', () => {
  it('has a rule for every folder', () => {
    expect(folders.filter((folder) => !(folder in ALLOWED))).toEqual([]);
  });

  it('finds the imports it checks', () => {
    expect(all.length).toBeGreaterThan(100);
    expect(all.some((i) => i.folder === 'engine' && i.specifier.includes('layoutgraph'))).toBe(
      true
    );
  });

  it.each(folders)('%s imports only the folders its Go package imports', (folder) => {
    const allowed = new Set([folder, ...RUNTIME, ...(ALLOWED[folder] ?? [])]);
    const broken = all
      .filter((i) => i.folder === folder && i.specifier.startsWith('.'))
      // This spec reads every folder; it imports none of them.
      .filter((i) => i.file !== 'package-boundaries.spec.ts')
      .map((i) => ({ ...i, target: folderOf(resolve(SRC, dirname(i.file), i.specifier)) }))
      // A spec of the entry files may reach into the package to set a test up.
      .filter((i) => !(i.spec && i.folder === '(root)'))
      .filter((i) => !(i.spec && SPEC_ONLY[i.folder]?.includes(i.target)))
      .filter((i) => !allowed.has(i.target))
      .map((i) => `${i.file} imports ${i.target} (${i.specifier})`);
    expect(broken).toEqual([]);
  });

  it('keeps Mermaid out of the engine: only the adapter and the entry import it', () => {
    const broken = all
      .filter((i) => !i.spec && !i.specifier.startsWith('.'))
      .filter((i) => !MAY_IMPORT_MERMAID.has(i.folder))
      .map((i) => `${i.file} imports ${i.specifier}`);
    expect(broken).toEqual([]);
  });

  it('imports nothing but core outside its specs', () => {
    const packages = all
      .filter((i) => !i.spec && !i.specifier.startsWith('.'))
      .map((i) => i.specifier.split('/').slice(0, 2).join('/'));
    expect([...new Set(packages)]).toEqual(['@mermaid-js/core']);
  });

  it('has no folder that imports the adapter or the engine from below', () => {
    const below = Object.entries({ ...D2_LIB, ...TALA }).filter(
      ([folder, allowed]) =>
        folder !== 'engine' && (allowed.includes('engine') || allowed.includes('adapter'))
    );
    expect(below).toEqual([]);
  });
});
