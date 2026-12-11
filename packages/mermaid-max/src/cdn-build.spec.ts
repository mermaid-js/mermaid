/**
 * Max's CDN build (mermaid-js/mermaid-v13#1716; D908, D909, D911, D913): the real esbuild build
 * into a temporary directory. Browser behaviour (rendering math, ELK, hand-drawn, isolated host
 * copy, no plugin chunk fetched on plain flowchart) is in e2e/platform/cdn-max.spec.ts.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DETECTORS } from '@mermaid-js/mermaid-base/internal';
import {
  buildCdn,
  closureGzip,
  ESM_FILE,
  ESM_PLAIN_FILE,
  type CdnBuild,
} from '../scripts/cdn-build.ts';

const budget = JSON.parse(
  readFileSync(new URL('../size-budget.json', import.meta.url), 'utf8')
) as { entry: { gzipBytes: number } };
const ids = [...new Set(DETECTORS.flatMap((d) => (d.id ? [d.id] : [])))];
const packageDir = new Map<string, string>();
for (const dir of readdirSync(new URL('../../', import.meta.url))) {
  if (!dir.startsWith('diagram-')) continue;
  const pkg = JSON.parse(
    readFileSync(new URL(`../../${dir}/package.json`, import.meta.url), 'utf8')
  ) as { mermaid?: { id?: string } };
  if (pkg.mermaid?.id) packageDir.set(pkg.mermaid.id, dir);
}
const diagramChunk = (id: string) => `chunks/${packageDir.get(id) ?? `diagram-${id}`}`;

const PLUGIN_AND_LAYOUT_CHUNKS = [
  'plugin-hand-drawn',
  'plugin-html-labels',
  'plugin-icons',
  'plugin-interactions',
  'plugin-math-engine',
  'layout-elk-adapter',
  'layout-tidy-tree-engine',
  'layout-grid-engine',
] as const;

let out: CdnBuild;

beforeAll(async () => {
  out = await buildCdn(mkdtempSync(join(tmpdir(), 'mermaid-max-cdn-')));
  console.log(
    `Max CDN build: ${ESM_FILE} closure ${out.esmClosureGzip} B gz, ${out.files.length} files`
  );
}, 120_000);

afterAll(() => {
  rmSync(out.outdir, { recursive: true, force: true });
});

const file = (path: string) => out.files.find((f) => f.path === path);
const read = (path: string) => readFileSync(join(out.outdir, path), 'utf8');

/** `root` and every file it imports statically, transitively. */
function staticClosure(root: string = ESM_FILE): Set<string> {
  const seen = new Set<string>();
  const visit = (p: string): void => {
    if (seen.has(p)) return;
    seen.add(p);
    for (const i of file(p)?.imports ?? []) visit(i);
  };
  visit(root);
  return seen;
}

/** Every file under `dir`, relative to it, with `/` separators. */
function filesUnder(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(dir, path) : [path];
  });
}

describe("max's CDN build (mermaid-js/mermaid-v13#1716; D908, D909, D913)", () => {
  it('emits minified and unminified lazy ESM entries only (no single-file IIFE)', () => {
    for (const name of [ESM_FILE, ESM_PLAIN_FILE]) {
      expect(existsSync(join(out.outdir, name)), name).toBe(true);
      expect(file(name), name).toBeDefined();
    }
    expect(existsSync(join(out.outdir, 'mermaid-max.js'))).toBe(false);
    expect(existsSync(join(out.outdir, 'mermaid-max.min.js'))).toBe(false);
    expect(read(ESM_PLAIN_FILE).length).toBeGreaterThan(read(ESM_FILE).length);
  });

  it('gives every diagram, ascii entry, theme, plugin and layout engine a stable lazy chunk', () => {
    for (const id of ids) {
      expect(file(`${diagramChunk(id)}.mjs`), id).toBeDefined();
      expect(file(`chunks/esm/${packageDir.get(id) ?? `diagram-${id}`}.mjs`), id).toBeDefined();
    }
    for (const id of DETECTORS.filter((d) => d.formats?.includes('ascii')).map((d) => d.id))
      expect(file(`${diagramChunk(id!)}-ascii.mjs`), id).toBeDefined();
    expect(file('chunks/core-theme-specs-dark.mjs')).toBeDefined();

    for (const name of PLUGIN_AND_LAYOUT_CHUNKS) {
      expect(file(`chunks/${name}.mjs`), `chunks/${name}.mjs`).toBeDefined();
      expect(file(`chunks/esm/${name}.mjs`), `chunks/esm/${name}.mjs`).toBeDefined();
    }
  });

  it('keeps diagrams, plugins and layout engines out of the ESM entries static closures', () => {
    const seenMin = staticClosure(ESM_FILE);
    expect(
      [...seenMin].filter((p) => !/^(?:mermaid-max\.esm\.min\.mjs|chunks\/chunk-)/.test(p))
    ).toEqual([]);
    const entriesMin = new Set([...seenMin].map((p) => file(p)?.entryPoint).filter(Boolean));
    expect(entriesMin).toEqual(new Set(['packages/mermaid-max/src/cdn.ts']));
    expect(out.esmClosureGzip).toBe(closureGzip(out.files, ESM_FILE));

    const seenPlain = staticClosure(ESM_PLAIN_FILE);
    expect(
      [...seenPlain].filter((p) => !/^(?:mermaid-max\.esm\.mjs|chunks\/esm\/chunk-)/.test(p))
    ).toEqual([]);

    // None of the heavy third-party engines may be in the initial static closure.
    const closureText = [...seenMin].map(read).join('\n');
    for (const needle of ['RoughGenerator', 'DOMPurify.sanitize', 'MathJax', 'saveDispatch']) {
      // Allow the short legal-notice banner to mention library names; verify code body excludes engines.
      const codeOnly = [...seenMin]
        .map((p) => read(p).replace(/^\/\*![\s\S]*?\*\/\s*/, ''))
        .join('\n');
      expect(codeOnly.includes(needle), needle).toBe(false);
    }
    // Plain flowchart static closure also excludes every plugin and layout engine chunk.
    const flowClosure = new Set([...seenMin, ...staticClosure('chunks/diagram-flowchart.mjs')]);
    for (const name of PLUGIN_AND_LAYOUT_CHUNKS) {
      expect(flowClosure.has(`chunks/${name}.mjs`), name).toBe(false);
    }
    expect(closureText.length).toBeGreaterThan(0);
  });

  it('keeps the ESM entry and its static imports within the committed max entry budget (D909, mermaid-js/mermaid-v13#1720)', () => {
    expect(out.esmClosureGzip).toBe(closureGzip(out.files, ESM_FILE));
    expect(out.esmClosureGzip).toBeLessThanOrEqual(budget.entry.gzipBytes);
  });

  it('loads every lazy chunk through cdnBase, never relative to the importing file', () => {
    expect(out.files.filter((f) => f.lazy.length > 0)).toEqual([]);
    const entryMin = [...staticClosure(ESM_FILE)].map(read).join('');
    expect(entryMin).toContain('"chunks/diagram-flowchart.mjs"');
    expect(entryMin).toContain('"chunks/plugin-hand-drawn.mjs"');
    expect(entryMin).toContain('"chunks/plugin-html-labels.mjs"');
    expect(entryMin).toContain('"chunks/plugin-icons.mjs"');
    expect(entryMin).toContain('"chunks/plugin-interactions.mjs"');
    expect(entryMin).toContain('"chunks/plugin-math-engine.mjs"');
    expect(entryMin).toContain('"chunks/layout-elk-adapter.mjs"');
    expect(entryMin).toContain('"chunks/layout-tidy-tree-engine.mjs"');
    expect(entryMin).toContain('"chunks/layout-grid-engine.mjs"');
    expect(entryMin).not.toContain('Symbol.for(');

    const entryPlain = [...staticClosure(ESM_PLAIN_FILE)].map(read).join('');
    expect(entryPlain).toContain('"chunks/esm/diagram-flowchart.mjs"');
    expect(entryPlain).toContain('"chunks/esm/plugin-math-engine.mjs"');
    expect(entryPlain).toContain('"chunks/esm/layout-elk-adapter.mjs"');
  });

  it('ships no .map files and no sourceMappingURL comments (D913, mermaid-js/mermaid-v13#1718)', () => {
    const written = filesUnder(out.outdir);
    expect(written.length).toBeGreaterThan(0);
    expect(written.filter((p) => p.endsWith('.map'))).toEqual([]);
    expect(written.filter((p) => read(p).includes('sourceMappingURL'))).toEqual([]);
  });

  it('keeps third-party licence notices in the build and emits no MPL-2.0 JS comments (D818)', () => {
    // Full THIRD_PARTY_NOTICES travels inside dist/ for standalone host copies.
    expect(existsSync(join(out.outdir, 'THIRD_PARTY_NOTICES'))).toBe(true);
    const notices = read('THIRD_PARTY_NOTICES');
    for (const credit of [
      '@mathjax/src',
      '@mathjax/mathjax-tex-font',
      'elkjs',
      'DOMPurify',
      'Apache License',
      'roughjs',
      '@iconify/utils',
      'non-layered-tidy-tree-layout',
      'd3-sankey',
      'd3-hierarchy',
      'venn.js',
      '@braintree/sanitize-url',
    ]) {
      expect(notices.includes(credit), `THIRD_PARTY_NOTICES should credit ${credit}`).toBe(true);
    }

    // Inline legal banners in the entries and third-party chunks.
    const chunkCredits: readonly (readonly [string, readonly string[]])[] = [
      [ESM_FILE, ['MathJax', 'elkjs', 'DOMPurify', 'roughjs', 'THIRD_PARTY_NOTICES']],
      [ESM_PLAIN_FILE, ['MathJax', 'elkjs', 'DOMPurify', 'roughjs', 'THIRD_PARTY_NOTICES']],
      ['chunks/plugin-math-engine.mjs', ['MathJax', 'Apache-2.0']],
      ['chunks/layout-elk-adapter.mjs', ['elkjs', 'EPL-2.0']],
      ['chunks/plugin-html-labels.mjs', ['DOMPurify', 'Apache-2.0']],
      ['chunks/plugin-hand-drawn.mjs', ['roughjs', 'MIT']],
      ['chunks/plugin-icons.mjs', ['@iconify/utils', 'MIT']],
      ['chunks/layout-tidy-tree-engine.mjs', ['non-layered-tidy-tree-layout', 'MIT']],
      ['chunks/diagram-sankey.mjs', ['d3-sankey', 'BSD-3-Clause']],
      ['chunks/diagram-treemap.mjs', ['d3-hierarchy', 'ISC']],
      ['chunks/diagram-venn.mjs', ['venn.js', 'MIT']],
    ];
    for (const [path, needles] of chunkCredits) {
      const text = read(path);
      expect(text.startsWith('/*!'), `${path} should start with a legal notice banner`).toBe(true);
      const banner = text.slice(0, text.indexOf('*/') + 2);
      for (const n of needles) {
        expect(banner.includes(n), `${path} banner should include ${n}`).toBe(true);
      }
    }

    // No JS file carries an MPL-2.0 comment (DOMPurify is elected under Apache-2.0, D818).
    const jsFiles = filesUnder(out.outdir).filter((p) => p.endsWith('.mjs'));
    for (const p of jsFiles) {
      expect(read(p), `${p} must not mention Mozilla Public License`).not.toMatch(
        /Mozilla Public License|mozilla\.org\/MPL/i
      );
    }
  });

  it('exports both lazy ESM CDN entries and lists them in sideEffects in package.json', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as {
      exports: Record<string, unknown>;
      sideEffects: string[];
      files: string[];
    };
    expect(manifest.exports[`./dist/${ESM_FILE}`]).toBe(`./dist/${ESM_FILE}`);
    expect(manifest.exports[`./dist/${ESM_PLAIN_FILE}`]).toBe(`./dist/${ESM_PLAIN_FILE}`);
    expect(manifest.sideEffects).toEqual([`./dist/${ESM_PLAIN_FILE}`, `./dist/${ESM_FILE}`]);
    expect(manifest.files).toEqual(expect.arrayContaining(['dist', 'THIRD_PARTY_NOTICES']));
  });
});
