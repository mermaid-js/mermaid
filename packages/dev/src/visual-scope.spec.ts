import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  changedFixtures,
  classifyPaths,
  decideFromHashes,
  decideNightly,
  decidePushFromHashes,
  decidePushWithoutHashes,
  decideWithoutHashes,
  directFixturesOf,
  fullAfterFailure,
  removedFixtures,
  replayPaths,
  summarize,
} from './visual-scope.ts';
import {
  browserDepChanged,
  extractVisualJobSection,
  isCompletedArgosStatus,
  visualJobChanged,
} from './visual-scope-diff.ts';

describe('classifyPaths', () => {
  it('compares when rendering code changed, whichever package it is in', () => {
    for (const file of [
      'packages/diagram-flowchart/src/render/shapes.ts',
      'packages/core/src/layout/layered/rank.ts',
      'packages/shared/src/svg/graph.ts',
      'packages/layout-elk/src/index.ts',
      'packages/plugin-hand-drawn/src/index.ts',
      'packages/mermaid/src/api.ts',
      'pnpm-lock.yaml',
      'e2e/diagrams/flowchart/pr-check/new.mmd',
      '.github/workflows/visual-nightly.yml',
    ]) {
      expect(classifyPaths([file]).kind, file).toBe('compare');
    }
  });

  it('runs everything when code the Node comparison cannot see changed', () => {
    for (const file of [
      'packages/dev/src/browser/viewer.ts',
      'packages/dev/src/browser/fonts.ts',
      'packages/dev/src/adapter.ts',
      'packages/dev/src/plugins.ts',
      'packages/dev/src/routes.ts',
      'packages/dev/www/e2e.html',
      'packages/dev/package.json',
      'e2e/helpers/util.ts',
      'e2e/rendering/mmd-snapshots.spec.ts',
      'playwright.config.ts',
      'package.json',
      'packages/mermaid-base/src/dom.ts',
      '.github/workflows/ci.yml',
      '.github/scripts/argos-upload.sh',
    ]) {
      const verdict = classifyPaths(['packages/diagram-pie/src/render.ts', file]);
      expect(verdict.kind, file).toBe('full');
      expect(verdict.reason).toContain(file);
    }
  });

  it('skips when every file is prose, a test, dev-explorer UI or a non-rendering package', () => {
    const files = [
      'v13/docs/DECISIONS.md',
      'README.md',
      '.changeset/quiet-cats.md',
      'packages/diagram-pie/src/render.spec.ts',
      'packages/mermaid-base/src/dom.spec.ts',
      'packages/dev/src/gallery.spec.ts',
      'packages/dev/src/gallery.ts',
      'packages/dev/src/browser/explorer/ascii-settings.ts',
      'packages/dev/src/browser/explorer/save-dialog.ts',
      'packages/dev/src/browser/compare-pane.ts',
      'packages/dev/www/dev/index.html',
      'packages/dev/www/smoke.html',
      'packages/dev/src/smoke/build.ts',
      'packages/dev/src/cli/dev.ts',
      'packages/dev/src/cli/visual-replay.ts',
      'e2e/helpers/util.spec.ts',
      'packages/conformance/src/pie/suite.ts',
      'packages/bench/src/pr-check.ts',
      'packages/language-service/src/index.ts',
      'tools/release/src/publish.ts',
    ];
    expect(classifyPaths(files).kind).toBe('skip');
    expect(classifyPaths([...files, 'packages/core/src/theme/base.ts']).kind).toBe('compare');
  });

  it('uses content inspection to avoid false full runs on package.json and ci.yml (D944)', () => {
    const noBrowserChanges = {
      isBrowserPackageChange: () => false,
      isVisualJobChange: () => false,
    };
    expect(classifyPaths(['package.json', 'pnpm-lock.yaml'], noBrowserChanges).kind).toBe(
      'compare'
    );
    expect(classifyPaths(['packages/dev/package.json'], noBrowserChanges).kind).toBe('compare');
    expect(classifyPaths(['.github/workflows/ci.yml'], noBrowserChanges).kind).toBe('compare');

    expect(classifyPaths(['package.json'], { isBrowserPackageChange: () => true }).kind).toBe(
      'full'
    );
    expect(
      classifyPaths(['.github/workflows/ci.yml'], { isVisualJobChange: () => true }).kind
    ).toBe('full');
  });

  it('compares when it is told of no files at all', () => {
    expect(classifyPaths([]).kind).toBe('compare');
  });
});

describe('content-aware diff helpers (D944)', () => {
  it('detects browser/font/harness dependency changes in package.json and ignores dev tools', () => {
    const base = JSON.stringify({
      devDependencies: {
        eslint: '^9.26.0',
        '@playwright/test': '^1.62.1',
        '@fontsource/arimo': '^5.3.1',
        esbuild: '^0.25.12',
      },
    });
    const eslintBump = JSON.stringify({
      devDependencies: {
        eslint: '^10.0.0',
        '@playwright/test': '^1.62.1',
        '@fontsource/arimo': '^5.3.1',
        esbuild: '^0.25.12',
      },
      scripts: { lint: 'eslint .' },
    });
    const playwrightBump = JSON.stringify({
      devDependencies: {
        eslint: '^9.26.0',
        '@playwright/test': '^1.63.0',
        '@fontsource/arimo': '^5.3.1',
        esbuild: '^0.25.12',
      },
    });
    const fontAdded = JSON.stringify({
      devDependencies: {
        eslint: '^9.26.0',
        '@playwright/test': '^1.62.1',
        '@fontsource/arimo': '^5.3.1',
        '@fontsource-variable/recursive': '^5.2.0',
        esbuild: '^0.25.12',
      },
    });

    expect(browserDepChanged(base, eslintBump)).toBe(false);
    expect(browserDepChanged(base, playwrightBump)).toBe(true);
    expect(browserDepChanged(base, fontAdded)).toBe(true);
    expect(browserDepChanged('{bad json', base)).toBe(true);
    expect(browserDepChanged('[]', base)).toBe(true);
  });

  it('detects changes only in the visual job block (or top-level env) of ci.yml', () => {
    const base = [
      'name: CI',
      'jobs:',
      '  lint:',
      '    runs-on: ubuntu',
      '    steps:',
      '      - run: pnpm lint',
      '  visual:',
      '    name: Visual baseline',
      '    steps:',
      '      - run: pnpm visual',
      '  # comment for e2e-platform',
      '  e2e-platform:',
      '    runs-on: ubuntu',
    ].join('\n');
    const lintEdited = base.replace('pnpm lint', 'pnpm lint --quiet');
    const nextCommentEdited = base.replace('# comment for e2e-platform', '# updated comment');
    const visualEdited = base.replace('pnpm visual', 'pnpm visual --full');
    const topEnvAdded = `env:\n  FOO: bar\n${base}`;

    expect(visualJobChanged(base, lintEdited)).toBe(false);
    expect(visualJobChanged(base, nextCommentEdited)).toBe(false);
    expect(visualJobChanged(base, visualEdited)).toBe(true);
    expect(visualJobChanged(base, topEnvAdded)).toBe(true);
    expect(visualJobChanged('name: CI\njobs:\n  lint:\n    runs-on: ubuntu\n', base)).toBe(true);
  });

  it('extracts the visual job section from the repository ci.yml', () => {
    const ciYaml = readFileSync(
      join(import.meta.dirname, '..', '..', '..', '.github', 'workflows', 'ci.yml'),
      'utf8'
    );
    const section = extractVisualJobSection(ciYaml);
    expect(section).toBeDefined();
    expect(section).toContain('Visual baseline');
    expect(section).toContain('argos-upload.sh');
    expect(section).not.toContain('e2e-platform:');
  });

  it('matches only completed, non-skipped Argos commit statuses', () => {
    expect(
      isCompletedArgosStatus(
        [
          {
            context: 'argos/mermaid',
            state: 'success',
            description: 'Auto-approved, no changes found',
          },
        ],
        'argos/mermaid',
        ['success']
      )
    ).toBe(true);
    expect(
      isCompletedArgosStatus(
        [{ context: 'argos/mermaid', state: 'success', description: 'Build skipped' }],
        'argos/mermaid',
        ['success']
      )
    ).toBe(false);
    expect(
      isCompletedArgosStatus(
        [{ context: 'argos/mermaid', state: 'pending', description: 'Build in progress...' }],
        'argos/mermaid',
        ['success']
      )
    ).toBe(false);
    expect(
      isCompletedArgosStatus(
        [
          {
            context: 'argos/mermaid/nightly',
            state: 'failure',
            description: '5 changed, waiting for your decision',
          },
        ],
        'argos/mermaid/nightly',
        ['success', 'failure']
      )
    ).toBe(true);
  });
});

describe('changedFixtures and removedFixtures', () => {
  const base = {
    'pie/pr-check/a.mmd': '1',
    'pie/pr-check/b.mmd': '2',
    'pie/pr-check/gone.mmd': '3',
  };
  const head = {
    'pie/pr-check/b.mmd': 'changed',
    'pie/pr-check/a.mmd': '1',
    'pie/baseline/new.mmd': '4',
  };

  it('lists fixtures that are new or render differently, and not removed ones', () => {
    expect(changedFixtures(base, head)).toEqual(['pie/baseline/new.mmd', 'pie/pr-check/b.mmd']);
  });

  it('lists fixtures removed from base', () => {
    expect(removedFixtures(base, head)).toEqual(['pie/pr-check/gone.mmd']);
  });
});

describe('directFixturesOf', () => {
  it('extracts .mmd paths under e2e/diagrams/ and ignores everything else (D952)', () => {
    expect([
      ...directFixturesOf([
        'e2e/diagrams/flowchart/nightly-check/step-animation-badges.mmd',
        'e2e/diagrams/pie/visual-check/nested/case.MMD',
        'e2e/diagrams/flowchart/nightly-check/README.md',
        'packages/diagram-flowchart/src/render/step.ts',
        'dev-diagrams/sample.mmd',
      ]),
    ]).toEqual([
      'flowchart/nightly-check/step-animation-badges.mmd',
      'pie/visual-check/nested/case.MMD',
    ]);
  });
});

describe('decideFromHashes', () => {
  const tiers = ['pr-check', 'baseline'];

  it('photographs the changed fixtures of this run’s tiers and leaves the rest to the nightly', () => {
    const decision = decideFromHashes(
      ['pie/pr-check/a.mmd', 'pie/nightly-check/b.mmd', 'er-diagram/baseline/themes/c.mmd'],
      tiers
    );
    expect(decision.mode).toBe('subset');
    expect(decision.photograph).toEqual(['pie/pr-check/a.mmd', 'er-diagram/baseline/themes/c.mmd']);
    expect(decision.nightly).toEqual(['pie/nightly-check/b.mmd']);
  });

  it('skips when nothing of this run’s tiers changed, and still reports the nightly tiers', () => {
    expect(decideFromHashes([], tiers).mode).toBe('skip');
    const decision = decideFromHashes(['pie/visual-check/a.mmd'], tiers);
    expect(decision.mode).toBe('skip');
    expect(decision.nightly).toEqual(['pie/visual-check/a.mmd']);
  });

  it('photographs directly added or edited nightly-tier fixtures on a PR without photographing untouched ones (D952)', () => {
    const direct = new Set(['flowchart/nightly-check/step-animation-badges.mmd']);
    const onlyNew = decideFromHashes(
      ['flowchart/nightly-check/step-animation-badges.mmd'],
      tiers,
      direct
    );
    expect(onlyNew.mode).toBe('subset');
    expect(onlyNew.reason).toBe('1 fixture renders differently');
    expect(onlyNew.photograph).toEqual(['flowchart/nightly-check/step-animation-badges.mmd']);
    expect(onlyNew.nightly).toEqual([]);

    const mixed = decideFromHashes(
      [
        'flowchart/nightly-check/step-animation-badges.mmd',
        'flowchart/nightly-check/existing-untouched.mmd',
        'flowchart/pr-check/basic.mmd',
      ],
      tiers,
      direct
    );
    expect(mixed.mode).toBe('subset');
    expect(mixed.reason).toBe('2 fixtures render differently');
    expect(mixed.photograph).toEqual([
      'flowchart/nightly-check/step-animation-badges.mmd',
      'flowchart/pr-check/basic.mmd',
    ]);
    expect(mixed.nightly).toEqual(['flowchart/nightly-check/existing-untouched.mmd']);

    // A metadata-only edit to a nightly-check fixture whose SVG did not change still skips.
    expect(decideFromHashes([], tiers, direct).mode).toBe('skip');
  });
});

describe('decideWithoutHashes', () => {
  const rendering = ['packages/core/src/svg/writer.ts'];

  it('photographs everything outside a pull request: that run is the baseline', () => {
    for (const event of ['push', 'workflow_dispatch', 'merge_group']) {
      expect(decideWithoutHashes({ event, forceFull: false, files: [] })?.mode, event).toBe('full');
    }
  });

  it('photographs everything on a PR with the label', () => {
    const decision = decideWithoutHashes({
      event: 'pull_request',
      forceFull: true,
      files: ['a.md'],
    });
    expect(decision?.mode).toBe('full');
    expect(decision?.reason).toContain('ci: visual full');
  });

  it('follows the paths, and leaves rendering changes to the hashes', () => {
    const on = (files: string[]) =>
      decideWithoutHashes({ event: 'pull_request', forceFull: false, files });
    expect(on(['playwright.config.ts'])?.mode).toBe('full');
    expect(on(['README.md'])?.mode).toBe('skip');
    expect(on(rendering)).toBeUndefined();
  });
});

describe('push baseline scoping (D944)', () => {
  const tiers = ['pr-check', 'baseline'];
  const baselineSha = 'abcdef1234567890abcdef1234567890abcdef12';

  it('refreshes full baseline when no recent Argos reference commit is found', () => {
    expect(decidePushWithoutHashes({ files: ['README.md'] })?.mode).toBe('full');
  });

  it('skips push baseline when no files or only non-rendering files changed since baseline', () => {
    expect(decidePushWithoutHashes({ baselineSha, files: [] })?.mode).toBe('skip');
    expect(
      decidePushWithoutHashes({
        baselineSha,
        files: ['README.md', 'packages/dev/src/browser/explorer/ascii-settings.ts'],
      })?.mode
    ).toBe('skip');
    expect(decidePushWithoutHashes({ baselineSha, files: ['playwright.config.ts'] })?.mode).toBe(
      'full'
    );
    expect(
      decidePushWithoutHashes({ baselineSha, files: ['packages/core/src/svg/writer.ts'] })
    ).toBeUndefined();
  });

  it('skips push baseline when zero PR-tier fixtures were added, modified or removed', () => {
    const base = { 'pie/pr-check/a.mmd': '1', 'pie/nightly-check/n.mmd': '2' };
    const head = { 'pie/pr-check/a.mmd': '1', 'pie/nightly-check/n.mmd': 'changed' };
    const decision = decidePushFromHashes(base, head, tiers, baselineSha);
    expect(decision.mode).toBe('skip');
    expect(decision.nightly).toEqual(['pie/nightly-check/n.mmd']);
  });

  it('runs full baseline when a PR-tier fixture is modified, added or removed', () => {
    const base = { 'pie/pr-check/a.mmd': '1', 'pie/baseline/b.mmd': '2' };
    expect(
      decidePushFromHashes(base, { ...base, 'pie/pr-check/a.mmd': 'changed' }, tiers, baselineSha)
        .mode
    ).toBe('full');
    expect(decidePushFromHashes(base, { 'pie/pr-check/a.mmd': '1' }, tiers, baselineSha).mode).toBe(
      'full'
    );
    expect(
      decidePushFromHashes(base, { 'pie/pr-check/a.mmd': '1' }, tiers, baselineSha).reason
    ).toContain('1 removed');
  });
});

describe('nightly scoping (D944)', () => {
  const headSha = '1111111111111111111111111111111111111111';
  const prevSha = '2222222222222222222222222222222222222222';

  it('always runs full on manual dispatch or when no prior nightly build is found', () => {
    expect(
      decideNightly({ event: 'workflow_dispatch', headSha, lastNightlySha: headSha }).mode
    ).toBe('full');
    expect(decideNightly({ event: 'schedule', headSha }).mode).toBe('full');
  });

  it('skips scheduled nightly when HEAD already has a nightly build or only non-rendering files changed', () => {
    expect(decideNightly({ event: 'schedule', headSha, lastNightlySha: headSha }).mode).toBe(
      'skip'
    );
    expect(
      decideNightly({ event: 'schedule', headSha, lastNightlySha: prevSha, files: [] }).mode
    ).toBe('skip');
    expect(
      decideNightly({
        event: 'schedule',
        headSha,
        lastNightlySha: prevSha,
        files: ['v13/docs/decisions/D944.md', 'packages/core/src/a.spec.ts'],
      }).mode
    ).toBe('skip');
  });

  it('runs full scheduled nightly for any rendering, fixture, dependency or workflow change', () => {
    for (const file of [
      'packages/core/src/svg/writer.ts',
      'e2e/diagrams/pie/nightly-check/a.mmd',
      'package.json',
      'pnpm-lock.yaml',
      '.github/workflows/visual-nightly.yml',
    ]) {
      expect(
        decideNightly({ event: 'schedule', headSha, lastNightlySha: prevSha, files: [file] }).mode,
        file
      ).toBe('full');
    }
  });
});

describe('the fail-safe and the summary', () => {
  it('photographs everything when the comparison fails, and says why', () => {
    const decision = fullAfterFailure(new Error('pnpm install failed'));
    expect(decision.mode).toBe('full');
    expect(decision.reason).toContain('pnpm install failed');
  });

  it('names the mode, the reason and the fixtures by folder', () => {
    const text = summarize(
      decideFromHashes(
        ['pie/pr-check/a.mmd', 'pie/pr-check/b.mmd', 'gantt/nightly-check/c.mmd'],
        ['pr-check']
      )
    );
    expect(text).toContain('### Visual scope: subset');
    expect(text).toContain('**Photographed (pie 2):**');
    expect(text).toContain('- `pie/pr-check/a.mmd`');
    expect(text).toContain('only the nightly photographs (gantt 1)');
  });

  it('cuts a long list short and says how many more there are', () => {
    const many = Array.from(
      { length: 45 },
      (_, i) => `pie/pr-check/f${String(i).padStart(2, '0')}.mmd`
    );
    const text = summarize(decideFromHashes(many, ['pr-check']));
    expect(text).toContain('- and 5 more');
    expect(text).not.toContain('f44.mmd');
  });
});

describe('replayPaths', () => {
  it('counts what the path rules decide and which files forced a full run', () => {
    const replay = replayPaths([
      ['packages/core/src/svg/writer.ts'],
      ['README.md'],
      ['packages/dev/src/adapter.ts', 'packages/core/src/svg/writer.ts'],
      ['packages/dev/src/adapter.ts'],
      ['playwright.config.ts'],
    ]);
    expect(replay).toMatchObject({ total: 5, full: 3, compare: 1, skip: 1 });
    expect(replay.fullBecause).toEqual([
      ['packages/dev/src/adapter.ts', 2],
      ['playwright.config.ts', 1],
    ]);
  });
});
