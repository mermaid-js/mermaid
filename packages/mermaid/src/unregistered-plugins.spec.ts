/**
 * Installing a plugin does not enable it (D585, D590): in Node, `mermaid` loads the same entry
 * as everywhere else and reads no `node_modules`. A plugin that is installed and declared but
 * not registered gives `UNSUPPORTED_DIAGRAM`, whose message says how to register it, and an
 * installed extension does not run. The app is a temp folder and the process works in it.
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
// The `.` entry, which Node now loads like every other environment.
import { createMermaid, MermaidError } from './index.ts';

type Files = Record<string, string>;

const pkg = (name: string, mermaid: unknown, files: Files): Files => ({
  'package.json': JSON.stringify({ name, version: '1.0.0', type: 'module', mermaid }),
  ...files,
});

/** A diagram plugin for `box <text>`; its detector and entry would draw `box: <text>`. */
const BOX = pkg(
  'mermaid-box',
  {
    plugin: 'diagram',
    id: 'box',
    detector: './detector.js',
    entry: './index.js',
    export: 'plugin',
  },
  {
    'detector.js': `export function detector(text) { return text.trimStart().startsWith('box'); }\n`,
    'index.js': `export const plugin = {
  id: 'box', layoutKind: 'custom', formats: ['svg'], detector: () => true,
  parse: (text) => ({ model: text, ast: { id: 'x', type: 'T', range: { start: 0, end: text.length } },
    diagnostics: [], symbols: [], statements: [] }),
  render(model, _l, ctx, w) { w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', class: 'box' }); w.close(); },
};\n`,
  }
);

/** An extension that would add ` marked` to every diagram's svg class. */
const MARK = pkg(
  'mermaid-mark',
  { plugin: 'extension', id: 'mark', entry: './index.js', export: 'mark' },
  {
    'index.js': `export const mark = {
  id: 'mark',
  postRender(tree) {
    const [svg] = tree.children(tree.root);
    if (svg !== undefined) tree.setAttr(svg, 'class', tree.getAttr(svg, 'class') + ' marked');
  },
};\n`,
  }
);

/** Temp apps made by `app`, removed after each test. */
const apps: string[] = [];

/** A temp app that declares and installs `packages`, as `npm install` leaves it. */
function app(packages: Record<string, Files>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'mmd-unregistered-')));
  apps.push(root);
  const dependencies = Object.fromEntries(Object.keys(packages).map((n) => [n, '1.0.0']));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', dependencies }));
  for (const [name, files] of Object.entries(packages))
    for (const [file, text] of Object.entries(files)) {
      const path = join(root, 'node_modules', name, file);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, text);
    }
  return root;
}

async function rejection(p: Promise<unknown>): Promise<MermaidError> {
  const e = await p.then(
    () => undefined,
    (error: unknown) => error
  );
  expect(e).toBeInstanceOf(MermaidError);
  return e as MermaidError;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of apps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('an installed plugin that is not registered (D590)', () => {
  // This case passes on the base branch too: `./index.ts` never ran Node discovery, `node.ts`
  // did. The regression guards are the `exports['.']` case below and the SSR e2e's AUTOLOAD=off
  // run. This one pins the behaviour of the entry Node now loads.
  it('gives UNSUPPORTED_DIAGRAM, and an installed extension does not run', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(app({ 'mermaid-box': BOX, 'mermaid-mark': MARK }));
    const mermaid = createMermaid();
    const e = await rejection(mermaid.render('a', 'box hello'));
    expect(e.code).toBe('UNSUPPORTED_DIAGRAM');
    const r = await mermaid.render('b', 'flowchart LR\n  A --> B\n');
    expect(r.svg).not.toContain('marked');
    expect(r.warnings).toEqual([]);
  });

  it('says, in Node, to register it or to use @mermaid-js/plugin-autoload', async () => {
    const e = await rejection(createMermaid().render('a', 'box hello'));
    expect(e.message).toMatch(/^No diagram type detected matching given configuration for text: /);
    expect(e.message).toContain('registerExternalDiagrams');
    expect(e.message).toContain('@mermaid-js/plugin-autoload');
  });

  it('says, outside Node, only to register it: plugin-autoload is Node-only', () => {
    const mermaid = createMermaid();
    // Synchronous, so nothing else runs while `process` is a browser's (none).
    vi.stubGlobal('process', undefined);
    let e: unknown;
    try {
      mermaid.renderSync('box hello');
    } catch (error) {
      e = error;
    } finally {
      vi.unstubAllGlobals();
    }
    expect(e).toBeInstanceOf(MermaidError);
    expect((e as MermaidError).code).toBe('UNSUPPORTED_DIAGRAM');
    expect((e as MermaidError).message).toContain('registerExternalDiagrams');
    expect((e as MermaidError).message).not.toContain('plugin-autoload');
  });
});

describe('mermaid in Node', () => {
  it('loads the same entry as every other environment: no `node` export condition', () => {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8')
    ) as { exports: Record<string, Record<string, string>>; sideEffects: string[] };
    expect(Object.keys(manifest.exports['.']!)).not.toContain('node');
    expect(manifest.sideEffects.filter((f) => /node\.[jt]s$/.test(f))).toEqual([]);
  });
});
