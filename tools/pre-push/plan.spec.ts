import { describe, expect, it } from 'vitest';
import {
  codeReferencePattern,
  cspellTargets,
  findRemote,
  findRemotes,
  isDocsPath,
  lintTargets,
  reportLines,
  typecheckSteps,
} from './plan.ts';

describe('findRemote', () => {
  const remotes = (...lines: string[]): string => lines.join('\n') + '\n';

  it('finds the remote by its URL, whatever it is called', () => {
    const knut = remotes(
      'mermaid-js\tgit@github.com:mermaid-js/mermaid.git (fetch)',
      'mermaid-js\tgit@github.com:mermaid-js/mermaid.git (push)',
      'origin\tgit@github.com:Mermaid-Chart/mermaid-v13.git (fetch)'
    );
    expect(findRemote(knut)).toBe('mermaid-js');
    expect(findRemote(remotes('origin\thttps://github.com/mermaid-js/mermaid (fetch)'))).toBe(
      'origin'
    );
    expect(findRemote(remotes('up\tssh://git@github.com/Mermaid-JS/mermaid.git/ (fetch)'))).toBe(
      'up'
    );
  });

  it('skips the archived mermaid-js/mermaid-v13, which has no develop branch (D885)', () => {
    const knut = remotes(
      'mermaid-js\tgit@github.com:mermaid-js/mermaid-v13.git (fetch)',
      'mermaid-js\tgit@github.com:mermaid-js/mermaid-v13.git (push)',
      'upstream\tgit@github.com:mermaid-js/mermaid.git (fetch)',
      'upstream\tgit@github.com:mermaid-js/mermaid.git (push)'
    );
    expect(findRemotes(knut)).toEqual(['upstream']);
    expect(findRemote(remotes('origin\tgit@github.com:mermaid-js/mermaid-v13.git (fetch)'))).toBe(
      undefined
    );
  });

  it('does not take a fork for it', () => {
    const others = remotes(
      'origin\tgit@github.com:Mermaid-Chart/mermaid-v13.git (fetch)',
      'fork\tgit@github.com:someone/mermaid.git (fetch)',
      'mirror\thttps://example.com/x/mermaid-js/mermaid-v13-fork.git (fetch)',
      'mirror2\thttps://example.com/x/mermaid-js/mermaid-fork.git (fetch)'
    );
    expect(findRemotes(others)).toEqual([]);
    expect(findRemote(others)).toBeUndefined();
  });
});

describe('isDocsPath', () => {
  it('takes Markdown and the docs folders', () => {
    for (const path of [
      'AGENTS.md',
      'README.zh-CN.md',
      'docs/guide/intro.md',
      'v13/docs/DESIGN.md',
      'v13/docs/research/figure.svg',
      'packages/docs/syntax/flowchart.md',
      'packages/docs/img/logo.svg',
      'packages/diagram-pie/README.md',
      '.claude/skills/release-beta/SKILL.md',
    ])
      expect(isDocsPath(path), path).toBe(true);
  });

  it('leaves out Markdown that code reads, and code in a docs folder', () => {
    for (const path of [
      'packages/conformance/src/er/__snapshots__/er-errors.md',
      'packages/core/src/notes.md',
      'tools/release/fixtures/pkg/README.md',
      'packages/language-service/goldens/flowchart.md',
      'e2e/diagrams/pie/readme.md',
      '.changeset/brave-dogs-run.md',
      'v13/docs/agents/runs/265/ratios.mjs',
      'packages/docs/vite.config.ts',
      'packages/core/src/index.ts',
      'package.json',
    ])
      expect(isDocsPath(path), path).toBe(false);
  });
});

describe('codeReferencePattern', () => {
  const matches = (path: string, line: string): boolean =>
    new RegExp(codeReferencePattern(path)).test(line);

  it('matches a string that names the file', () => {
    const path = 'v13/docs/DECISIONS.md';
    expect(matches(path, "const DECISIONS_FILE = 'v13/docs/DECISIONS.md';")).toBe(true);
    expect(matches(path, "new URL('../../../v13/docs/DECISIONS.md', import.meta.url)")).toBe(true);
    expect(matches(path, '// see v13/docs/DECISIONS.md')).toBe(false);
    expect(matches(path, "'v13/docs/DECISIONSxmd'")).toBe(false);
  });

  it('matches a string that names a folder the file is in', () => {
    const fragment = 'v13/docs/migration/pie.md';
    expect(matches(fragment, "export const MIGRATION_FRAGMENTS = 'v13/docs/migration';")).toBe(
      true
    );
    expect(matches('v13/docs/syntax/pie.md', 'syntaxDoc: `v13/docs/syntax/${grammar}.md`,')).toBe(
      true
    );
    expect(matches('v13/docs/syntax/pie.md', "'v13/docs/syntax/flowchart.md'")).toBe(false);
    expect(
      matches('packages/docs/syntax/flowchart.md', "const dir = 'packages/docs/syntax';")
    ).toBe(true);
  });

  it('does not match on the docs roots themselves', () => {
    expect(matches('v13/docs/DESIGN.md', "ignore: ['v13/docs/**']")).toBe(false);
    expect(matches('docs/guide/intro.md', "'docs/'")).toBe(false);
    expect(matches('packages/docs/syntax/flowchart.md', "ignore: ['packages/docs/**']")).toBe(
      false
    );
    expect(matches('README.md', "'./'")).toBe(false);
  });
});

describe('lintTargets', () => {
  it('gives oxlint the script files and Prettier every file', () => {
    const files = ['packages/core/src/a.ts', 'tools/x.mjs', 'package.json', 'e2e/a.mmd'];
    expect(lintTargets(files)).toEqual({
      oxlint: ['packages/core/src/a.ts', 'tools/x.mjs'],
      prettier: files,
    });
  });

  it('lints the whole tree when the lint configuration changes', () => {
    for (const config of [
      'oxlint.config.ts',
      'oxlint-suppressions.json',
      'tools/eslint-plugin/index.ts',
    ]) {
      const files = ['packages/core/src/a.ts', config];
      expect(lintTargets(files)).toEqual({ oxlint: ['.'], prettier: files });
    }
  });

  it('lints the whole tree when the list is too long for a command line', () => {
    const files = Array.from({ length: 2001 }, (_, i) => `packages/core/src/f${i}.ts`);
    expect(lintTargets(files)).toEqual({ oxlint: ['.'], prettier: ['.'] });
  });
});

describe('cspellTargets', () => {
  it('selects packages/**/*.ts and tools/**/*.{ts,js}, excluding packages/docs and generated', () => {
    const files = [
      'packages/core/src/index.ts',
      'packages/core/src/generated/config.ts',
      'packages/diagram-pie/generated/grammar.ts',
      'packages/docs/vite.config.ts',
      'packages/core/src/helper.js',
      'tools/pre-push/plan.ts',
      'tools/eslint-plugin/index.js',
      'tools/x.mjs',
      'e2e/browser/smoke.spec.ts',
      'package.json',
    ];
    expect(cspellTargets(files)).toEqual({
      full: false,
      files: [
        'packages/core/src/index.ts',
        'tools/pre-push/plan.ts',
        'tools/eslint-plugin/index.js',
      ],
    });
  });

  it('returns an empty file list when no spell-checked files changed', () => {
    expect(cspellTargets(['package.json', '.github/workflows/ci.yml', 'README.md'])).toEqual({
      full: false,
      files: [],
    });
  });

  it('runs in full when cspell config or dictionaries change', () => {
    expect(cspellTargets(['packages/core/src/index.ts', 'cspell.config.yaml'])).toEqual({
      full: true,
      files: [],
    });
    expect(cspellTargets(['.cspell/mermaid-terms.txt'])).toEqual({
      full: true,
      files: [],
    });
  });

  it('runs in full when the changed-file list exceeds the command-line limit', () => {
    const files = Array.from({ length: 2001 }, (_, i) => `packages/core/src/f${i}.ts`);
    expect(cspellTargets(files)).toEqual({ full: true, files: [] });
  });
});

describe('typecheckSteps', () => {
  const root =
    'tsc -p tools/tsconfig.json && tsc -p e2e/dom/tsconfig.json && pnpm -r --parallel run typecheck';

  it('expands the root script into one tsc run per project', () => {
    const steps = typecheckSteps(root, [
      { dir: 'packages/core', typecheck: 'tsc -p tsconfig.json' },
      {
        dir: 'packages/dev',
        typecheck: 'tsc -p tsconfig.json && tsc -p ../../e2e/tsconfig.json',
      },
      { dir: 'packages/no-script' },
    ]);
    expect(steps).toEqual([
      { cwd: '.', project: 'tools/tsconfig.json', buildInfo: 'tools__tsconfig.json' },
      { cwd: '.', project: 'e2e/dom/tsconfig.json', buildInfo: 'e2e__dom__tsconfig.json' },
      {
        cwd: 'packages/core',
        project: 'tsconfig.json',
        buildInfo: 'packages__core__tsconfig.json',
      },
      { cwd: 'packages/dev', project: 'tsconfig.json', buildInfo: 'packages__dev__tsconfig.json' },
      {
        cwd: 'packages/dev',
        project: '../../e2e/tsconfig.json',
        buildInfo: 'packages__dev__..__..__e2e__tsconfig.json',
      },
    ]);
  });

  it('refuses a script it cannot run step by step, so that no step is skipped', () => {
    expect(() => typecheckSteps('tsc -p tools/tsconfig.json && node check.js', [])).toThrow(
      /node check\.js/
    );
    expect(() =>
      typecheckSteps(root, [{ dir: 'packages/core', typecheck: 'tsc --build' }])
    ).toThrow(/packages\/core/);
  });
});

describe('reportLines', () => {
  const passed = { name: 'cspell', ok: true, output: 'fine', log: 'logs/cspell.log' };

  it('says nothing when every check passed', () => {
    expect(reportLines([passed])).toEqual([]);
  });

  it('reports every failed check with the end of its output', () => {
    const long = Array.from({ length: 45 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
    const lines = reportLines([
      passed,
      { name: 'oxlint', ok: false, output: 'a.ts: error', log: 'logs/oxlint.log' },
      { name: 'knip', ok: false, output: long, log: 'logs/knip.log' },
    ]);
    expect(lines).toContain('── oxlint failed (logs/oxlint.log) ──');
    expect(lines).toContain('a.ts: error');
    expect(lines).toContain('… 5 lines above, in the log');
    expect(lines).not.toContain('line 5');
    expect(lines).toContain('line 6');
    expect(lines.at(-1)).toBe('pre-push: 2 of 3 checks failed: oxlint, knip');
  });
});
