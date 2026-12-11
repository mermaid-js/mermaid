import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BRAND_TYPES } from './index.ts';

// Each architecture lint rule is proven by linting a fixture as if it lived at a given path in
// the workspace, through the real root oxlint.config.ts. oxlint lints files, not text: every
// lint gets a directory of its own that mirrors the workspace, with a config that is the root
// config, and one oxlint run lints them all. The fixtures are snippets, not modules with a typed
// API, so the type-aware rules are off.
const root = join(import.meta.dirname, '..', '..');
const fixture = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');
const oxlintBin = join(
  dirname(createRequire(import.meta.url).resolve('oxlint/package.json')),
  'bin',
  'oxlint'
);

interface Message {
  readonly ruleId: string;
  readonly line: number;
  readonly message: string;
}

/** One lint: `code` as if it were the workspace file `asFile`. */
interface Lint {
  readonly code: string;
  readonly asFile: string;
}

const lints: Lint[] = [];
/** Registers a lint before the run; the returned function reads its messages after it. */
function lint(code: string, asFile: string): () => Message[] {
  const index = lints.push({ code, asFile }) - 1;
  return () => results.get(index) ?? [];
}

const results = new Map<number, Message[]>();
let dir = '';

/** `mermaid(no-clock)` → `mermaid/no-clock`; `eslint(no-console)` → `no-console`. */
const ruleId = (code: string): string =>
  code.replace(/^eslint\((.*)\)$/, '$1').replace(/^(.+)\((.*)\)$/, '$1/$2');

interface Diagnostic {
  readonly code?: string;
  readonly message: string;
  readonly filename: string;
  readonly labels: readonly { readonly span: { readonly line: number } }[];
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'mermaid-lint-rules-'));
  // Only the top config may set options.
  writeFileSync(
    join(dir, 'oxlint.config.ts'),
    'export default { options: { typeAware: false } };\n'
  );
  const rootConfig = JSON.stringify(join(root, 'oxlint.config.ts'));
  lints.forEach(({ code, asFile }, index) => {
    const at = join(dir, String(index));
    mkdirSync(dirname(join(at, asFile)), { recursive: true });
    writeFileSync(join(at, asFile), code);
    writeFileSync(
      join(at, 'oxlint.config.ts'),
      `import base from ${rootConfig};\nconst { options: _, ...rest } = base;\n` +
        "export default { ...rest, ignorePatterns: ['oxlint.config.ts'], overrides: [\n" +
        '  ...rest.overrides,\n' +
        // Snippets, not modules with a typed API, nor real tests.
        "  { files: ['**'], rules: { 'typescript/explicit-module-boundary-types': 'off', 'vitest/expect-expect': 'off' } },\n" +
        '] };\n'
    );
  });
  let out: string;
  try {
    out = execFileSync(process.execPath, [oxlintBin, '-f', 'json', '.'], {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (error) {
    // oxlint exits 1 when it reports anything; the report is still on stdout.
    out = (error as { stdout: string }).stdout;
  }
  const { diagnostics } = JSON.parse(out) as { diagnostics: Diagnostic[] };
  for (const d of diagnostics) {
    const index = Number(d.filename.split('/')[0]);
    const list = results.get(index) ?? [];
    list.push({
      ruleId: d.code ? ruleId(d.code) : `fatal: ${d.message}`,
      line: d.labels[0]?.span.line ?? 0,
      message: d.message,
    });
    results.set(index, list);
  }
  for (const list of results.values()) list.sort((a, b) => a.line - b.line);
}, 120_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const ruleIds = (messages: Message[]): string[] =>
  [...new Set(messages.map((m) => m.ruleId))].sort();

const CORE = 'packages/core/src/svg/fixture.ts';
const DIAGRAM = 'packages/diagram-flowchart/src/fixture.ts';
const OTHER_DIAGRAM = 'packages/diagram-sequence/src/fixture.ts';
const MERMAID = 'packages/mermaid/src/fixture.ts';
const SHARED = 'packages/shared/src/svg/fixture.ts';
const CORE_ASCII = 'packages/core/src/ascii/fixture.ts';
const DIAGRAM_ASCII = 'packages/diagram-flowchart/src/ascii/fixture.ts';
const DIAGRAM_ASCII_ENTRY = 'packages/diagram-flowchart/src/ascii.ts';
const DIAGRAM_LANGUAGE_ENTRY = 'packages/diagram-flowchart/src/language.ts';
const DIAGRAM_LANGUAGE = 'packages/diagram-flowchart/src/language/fixture.ts';
const DIAGRAM_PARSER = 'packages/diagram-flowchart/src/parser/fixture.ts';
const DIAGRAM_FACET = 'packages/diagram-flowchart/src/facet/fixture.ts';
const CORE_THEME = 'packages/core/src/theme/fixture.ts';
const PLUGIN = 'packages/plugin-math/src/fixture.ts';
const LAYOUT = 'packages/layout-elk/src/fixture.ts';

const FIRES: [string, string, string][] = [
  ['dom-globals.ts', CORE, 'no-restricted-globals'],
  ['dom-globals.ts', DIAGRAM, 'no-restricted-globals'],
  ['global-this.ts', CORE, 'no-restricted-globals'],
  ['console.ts', CORE, 'no-console'],
  ['console.ts', DIAGRAM, 'no-console'],
  ['clock.ts', CORE, 'mermaid/no-clock'],
  ['clock.ts', DIAGRAM, 'mermaid/no-clock'],
  ['import-npm-package.ts', CORE, 'mermaid/import-boundaries'],
  ['import-npm-package.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-npm-package.ts', MERMAID, 'mermaid/import-boundaries'],
  ['import-core.ts', CORE, 'mermaid/import-boundaries'],
  ['import-diagram.ts', CORE, 'mermaid/import-boundaries'],
  ['import-diagram.ts', SHARED, 'mermaid/import-boundaries'],
  ['import-shared.ts', CORE, 'mermaid/import-boundaries'],
  ['import-shared.ts', MERMAID, 'mermaid/import-boundaries'],
  ['import-shared-root.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-npm-package.ts', SHARED, 'mermaid/import-boundaries'],
  ['dom-globals.ts', SHARED, 'no-restricted-globals'],
  ['import-diagram.ts', OTHER_DIAGRAM, 'mermaid/import-boundaries'],
  ['import-mermaid.ts', CORE, 'mermaid/import-boundaries'],
  ['import-mermaid.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-optional-package.ts', CORE, 'mermaid/import-boundaries'],
  ['import-optional-package.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-optional-package.ts', MERMAID, 'mermaid/import-boundaries'],
  ['import-escapes-package.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-core-ascii.ts', DIAGRAM, 'mermaid/import-boundaries'],
  ['import-core-ascii.ts', MERMAID, 'mermaid/import-boundaries'],
  ['import-ascii-relative.ts', CORE, 'mermaid/import-boundaries'],
  ['import-svg-from-ascii.ts', CORE_ASCII, 'mermaid/import-boundaries'],
  ['import-render-from-language.ts', DIAGRAM_LANGUAGE_ENTRY, 'mermaid/import-boundaries'],
  ['import-render-from-parser.ts', DIAGRAM_LANGUAGE, 'mermaid/import-boundaries'],
  ['import-render-from-parser.ts', DIAGRAM_PARSER, 'mermaid/import-boundaries'],
  ['import-render-from-parser.ts', DIAGRAM_FACET, 'mermaid/import-boundaries'],
  ['global-config.ts', CORE, 'mermaid/no-global-config'],
  ['global-config.ts', DIAGRAM, 'mermaid/no-global-config'],
  ['nested-quantifier.ts', CORE, 'mermaid/no-nested-quantifier'],
  ['nested-quantifier.ts', DIAGRAM, 'mermaid/no-nested-quantifier'],
  ['trailing-quantifier.ts', CORE, 'mermaid/no-nested-quantifier'],
  ['trailing-quantifier.ts', DIAGRAM, 'mermaid/no-nested-quantifier'],
  ['magic-char-code.ts', CORE, 'mermaid/no-magic-char-code'],
  ['magic-char-code.ts', DIAGRAM, 'mermaid/no-magic-char-code'],
  ['brand-cast.ts', DIAGRAM, 'mermaid/no-brand-cast'],
  ['brand-cast.ts', SHARED, 'mermaid/no-brand-cast'],
  ['brand-cast.ts', MERMAID, 'mermaid/no-brand-cast'],
  ['brand-cast.ts', PLUGIN, 'mermaid/no-brand-cast'],
  ['brand-cast-core.ts', CORE_THEME, 'mermaid/no-brand-cast'],
  ['module-state.ts', DIAGRAM, 'mermaid/no-module-state'],
  ['module-state.ts', PLUGIN, 'mermaid/no-module-state'],
  ['module-state.ts', LAYOUT, 'mermaid/no-module-state'],
  ['locale-compare.ts', CORE, 'mermaid/no-locale-compare'],
  ['locale-compare.ts', DIAGRAM, 'mermaid/no-locale-compare'],
  ['enum.ts', MERMAID, 'mermaid/no-enum'],
  ['enum.ts', 'tools/x/src/fixture.ts', 'mermaid/no-enum'],
  ['type-naming.ts', MERMAID, 'mermaid/type-naming'],
];
const fires = FIRES.map(
  ([name, asFile, rule]) => [name, asFile, rule, lint(fixture(name), asFile)] as const
);

const CLEAN: [string, string][] = [
  ['import-core.ts', DIAGRAM],
  ['import-core.ts', MERMAID],
  ['import-core.ts', SHARED],
  ['import-shared.ts', DIAGRAM],
  ['import-diagram.ts', MERMAID],
  ['import-relative.ts', CORE],
  ['import-relative.ts', DIAGRAM],
  ['import-relative.ts', CORE_ASCII],
  ['import-core-ascii.ts', DIAGRAM_ASCII],
  ['import-core-ascii.ts', DIAGRAM_ASCII_ENTRY],
  ['import-parser-from-language.ts', DIAGRAM_LANGUAGE_ENTRY],
  ['import-parser-from-facet.ts', DIAGRAM_FACET],
  ['import-render-from-language.ts', DIAGRAM],
  ['linear-regex.ts', CORE],
  ['named-char-code.ts', DIAGRAM],
  ['dom-in-adapter.ts', MERMAID],
  ['fixed-date.ts', CORE],
  ['fixed-date.ts', DIAGRAM],
  ['clock.ts', MERMAID],
  ['clock.ts', 'packages/core/src/svg/fixture.spec.ts'],
  ['brand-cast-core.ts', CORE],
  ['brand-cast.ts', 'packages/diagram-flowchart/src/render/render.spec.ts'],
  ['brand-cast.ts', 'packages/shared/src/testing/fixture.ts'],
  ['brand-checked.ts', DIAGRAM],
  ['module-state.ts', CORE],
  ['module-state.ts', SHARED],
  ['module-state.ts', MERMAID],
  ['module-state.ts', 'packages/plugin-math/src/index.spec.ts'],
  ['module-state.ts', 'packages/diagram-flowchart/src/v12-specs/adapter.ts'],
  ['module-state.ts', 'packages/diagram-flowchart/src/ascii/flow.fixtures.ts'],
  ['module-const.ts', DIAGRAM],
  ['locale-compare.ts', MERMAID],
  ['locale-compare.ts', 'packages/core/src/svg/fixture.spec.ts'],
  ['type-names.ts', DIAGRAM],
];
const clean = CLEAN.map(([name, asFile]) => [name, asFile, lint(fixture(name), asFile)] as const);

const nested = lint(fixture('nested-quantifier.ts'), CORE);
const trailing = lint(fixture('trailing-quantifier.ts'), CORE);
const config = lint(fixture('global-config.ts'), CORE);
const clock = lint(fixture('clock.ts'), CORE);
const chars = lint(fixture('magic-char-code.ts'), DIAGRAM);
const parser = lint(fixture('import-render-from-parser.ts'), DIAGRAM_PARSER);
const optional = [CORE, DIAGRAM, MERMAID].map((file) =>
  lint(fixture('import-optional-package.ts'), file)
);
const casts = lint(fixture('brand-cast.ts'), DIAGRAM);
const state = lint(fixture('module-state.ts'), PLUGIN);
// TypeScript files have `no-var` already; a JavaScript module is held to `var` too.
const js = lint(
  'var n = 0;\nexport const next = () => n++;\n',
  'packages/plugin-math/src/fixture.js'
);
const facet = lint(fixture('import-render-from-facet.ts'), DIAGRAM_FACET);
const typeNames = lint(fixture('type-naming.ts'), MERMAID);

const coreTest = lint(
  "import { it } from 'vitest';\nimport { join } from 'node:path';\nit(join('a'), () => {});\n",
  'packages/core/src/svg/writer.spec.ts'
);
const NODE_ONLY_CODE = "import { parseArgs } from 'node:util';\nexport const p = parseArgs;\n";
const nodeOnly = Object.fromEntries(
  [
    'packages/mermaid/src/cli.ts',
    'packages/mermaid/src/cli-plugins.ts',
    MERMAID,
    'packages/core/src/cli.ts',
  ].map((file) => [file, lint(NODE_ONLY_CODE, file)])
);

describe('architecture lint rules fire', () => {
  it.each(fires)('%s in %s reports %s', (_name, _asFile, rule, messages) => {
    expect(ruleIds(messages())).toEqual([rule]);
  });

  it('reports every offending import, regex and lookup, not just the first', () => {
    expect(nested()).toHaveLength(2);
    expect(trailing().map((m) => m.message.startsWith('Unanchored quantifier'))).toEqual(
      Array(5).fill(true)
    );
    expect(config()).toHaveLength(2);
    expect(clock()).toHaveLength(3);
    expect(chars()).toHaveLength(3);
    expect(parser()).toHaveLength(2);
    for (const messages of optional) {
      expect(messages().map((m) => m.ruleId)).toEqual(Array(3).fill('mermaid/import-boundaries'));
    }
    expect(casts().map((m) => m.line)).toEqual([13, 14, 15, 16, 17, 18, 19]);
    expect(state().map((m) => m.line)).toEqual([2, 3, 4]);
    expect(js().map((m) => m.ruleId)).toEqual(['mermaid/no-module-state']);
    expect(facet().map((m) => m.ruleId)).toEqual(Array(6).fill('mermaid/import-boundaries'));
    expect(typeNames().map((m) => m.ruleId)).toEqual(Array(5).fill('mermaid/type-naming'));
  });
});

describe('mermaid/no-brand-cast', () => {
  it('knows every brand type that core/src/svg/types.ts declares', () => {
    const types = readFileSync(join(root, 'packages/core/src/svg/types.ts'), 'utf8');
    const declared = [...types.matchAll(/^export type (\w+)(?:<[^=]*>)? = ([^;]+);/gm)];
    const branded = new Set<string>(['Brand']);
    // An alias holds a brand when it names `Brand<…>` or an alias found before it.
    for (const [, name = '', body = ''] of declared) {
      if ([...branded].some((b) => new RegExp(`\\b${b}\\b`).test(body))) {
        branded.add(name);
      }
    }
    expect([...BRAND_TYPES].sort()).toEqual([...branded].sort());
  });
});

describe('architecture lint rules allow the intended directions', () => {
  it.each(clean)('%s in %s is clean', (_name, _asFile, messages) => {
    expect(ruleIds(messages())).toEqual([]);
  });

  it('lets core tests import vitest and node builtins', () => {
    expect(coreTest()).toEqual([]);
  });

  it("lets mermaid's Node-only files, and only those, import node builtins (D85, D589)", () => {
    const ids = (file: string) => nodeOnly[file]!().map((m) => m.ruleId);
    expect(ids('packages/mermaid/src/cli.ts')).toEqual([]);
    expect(ids('packages/mermaid/src/cli-plugins.ts')).toEqual([]);
    expect(ids(MERMAID)).toEqual(['mermaid/import-boundaries']);
    expect(ids('packages/core/src/cli.ts')).toEqual(['mermaid/import-boundaries']);
  });
});
