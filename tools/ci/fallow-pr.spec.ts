import { describe, expect, it } from 'vitest';
import {
  complexCandidatePaths,
  coveragePlan,
  filterCrapFindings,
  filterStaticPrivateCrapFindings,
  findMissingHealthBaselinePaths,
  formatAnnotations,
  formatConsoleLine,
  formatPrComment,
  isCrapCandidatePath,
  isFastCoverageSpec,
  mergeHealthFindings,
  orphanStaticCrapPaths,
  parseCliArgs,
  parseDeadCodeStaleness,
  parseDupesReport,
  parseHealthFindings,
  PR_COMMENT_MARKER,
  type FallowPrReport,
  type HealthFinding,
} from './fallow-pr.ts';

const CONFORMANCE_DIRS = ['flowchart', 'gantt', 'pie', 'tala', 'treeView', 'zenuml'];

describe('isCrapCandidatePath', () => {
  it('accepts production source files and mirrors .fallowrc.json exclusions', () => {
    expect(isCrapCandidatePath('packages/diagram-zenuml/src/parser/builder.ts')).toBe(true);
    expect(isCrapCandidatePath('tools/eslint-plugin/index.ts')).toBe(true);
    expect(isCrapCandidatePath('e2e/platform/harness/pack.ts')).toBe(true);
    // `.fallowrc.json` scores `__tests__/` helpers, `packages/examples/`, and non-`tools/` fixtures.
    expect(isCrapCandidatePath('packages/core/src/layout/__tests__/foo.ts')).toBe(true);
    expect(isCrapCandidatePath('packages/examples/src/demo.ts')).toBe(true);
    expect(isCrapCandidatePath('packages/conformance/src/fixtures/sankey-stub.ts')).toBe(true);

    expect(isCrapCandidatePath('packages/diagram-zenuml/src/parser/parse.spec.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/diagram-pie/src/generated/table.ts')).toBe(false);
    expect(isCrapCandidatePath('tools/eslint-plugin/fixtures/foo.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/docs/guide/intro.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/dev/www/index.js')).toBe(false);
    expect(isCrapCandidatePath('e2e/global-teardown.ts')).toBe(false);
    expect(isCrapCandidatePath('e2e/helpers/coverage.ts')).toBe(false);
    expect(isCrapCandidatePath('e2e/platform/check.mjs')).toBe(false);
    expect(isCrapCandidatePath('v13/docs/decisions/D896.md')).toBe(false);
  });
});

describe('parseCliArgs', () => {
  it('reads defaults and explicit flags', () => {
    expect(parseCliArgs([])).toEqual({ base: 'HEAD^1', skipCrap: false });
    expect(
      parseCliArgs(['--base', 'origin/develop', '--summary-file', 'out.md', '--skip-crap'])
    ).toEqual({
      base: 'origin/develop',
      summaryFile: 'out.md',
      skipCrap: true,
    });
  });
});

describe('coveragePlan', () => {
  it('maps diagram packages to their unit and case-insensitive conformance folders', () => {
    expect(
      coveragePlan(['packages/diagram-treeview/src/layout/layout.ts'], CONFORMANCE_DIRS)
    ).toEqual({
      targets: ['packages/conformance/src/treeView', 'packages/diagram-treeview'],
      projects: ['workspace'],
      canWiden: false,
    });
  });

  it('uses gantt-utc and gantt-la projects for diagram-gantt and plugin-interactions', () => {
    expect(coveragePlan(['packages/diagram-gantt/src/theme/table.ts'], CONFORMANCE_DIRS)).toEqual({
      targets: ['packages/conformance/src/gantt', 'packages/diagram-gantt'],
      projects: ['gantt-la', 'gantt-utc'],
      canWiden: false,
    });
    expect(coveragePlan(['packages/plugin-interactions/src/fold.ts'], CONFORMANCE_DIRS)).toEqual({
      targets: ['packages/plugin-interactions'],
      projects: ['gantt-utc', 'workspace'],
      canWiden: false,
    });
  });

  it('adds packages/mermaid specs for mermaid-base sources they exercise', () => {
    expect(coveragePlan(['packages/mermaid-base/src/draw-context.ts'], CONFORMANCE_DIRS)).toEqual({
      targets: ['packages/mermaid', 'packages/mermaid-base'],
      projects: ['workspace'],
      canWiden: false,
    });
  });

  it('narrows core by subdirectory (widening on demand) and targets language-service as a whole', () => {
    const files = [
      'packages/core/src/svg/writer.ts',
      'packages/core/src/layout/grid/router.ts',
      'packages/language-service/src/config/completion.ts',
    ];
    expect(coveragePlan(files, CONFORMANCE_DIRS, 'narrow')).toEqual({
      targets: [
        'packages/core/src/layout/grid',
        'packages/core/src/svg',
        'packages/language-service',
      ],
      projects: ['workspace'],
      canWiden: true,
    });
    expect(coveragePlan(files, CONFORMANCE_DIRS, 'wide')).toEqual({
      targets: ['packages/core', 'packages/language-service'],
      projects: ['workspace'],
      canWiden: false,
    });
  });

  it('filters out slow fuzzing/DDLT/timing/benchmark specs from PR CRAP coverage targets', () => {
    expect(isFastCoverageSpec('packages/language-service/src/front-matter.spec.ts')).toBe(true);
    expect(isFastCoverageSpec('packages/conformance/src/c4/ascii-corpus.spec.ts')).toBe(true);
    expect(isFastCoverageSpec('packages/language-service/src/property.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/layout-grid/src/grid.ddlt.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/core/src/layout/tree/tree.ddlt.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/bench/src/layout-tala.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/conformance/src/gantt/stress.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/conformance/src/c4/ascii-stress.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/core/src/layout/layered/foo-linear.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/layout-tala/src/placement/optimizer-quiet.spec.ts')).toBe(
      false
    );
    expect(isFastCoverageSpec('packages/bench/src/language-budget-sequence.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/core/src/svg/writer.ts')).toBe(false);
  });

  it('prunes nested redundant targets and ignores top-level conformance files', () => {
    expect(
      coveragePlan(
        [
          'packages/core/src/index.ts',
          'packages/core/src/text/markdown-warning.ts',
          'packages/conformance/src/mermaid-max-contract.ts',
        ],
        CONFORMANCE_DIRS,
        'narrow'
      )
    ).toEqual({
      targets: ['packages/core'],
      projects: ['workspace'],
      canWiden: true,
    });
  });

  it('maps tools, e2e helpers, and skips slow conformance/tala and unmapped root files', () => {
    expect(
      coveragePlan(
        [
          'tools/eslint-plugin/index.ts',
          'e2e/platform/harness/pack.ts',
          'packages/conformance/src/tala/end-to-end.ts',
          'scripts/misc.ts',
        ],
        CONFORMANCE_DIRS
      )
    ).toEqual({
      targets: ['e2e/helpers', 'tools/eslint-plugin'],
      projects: ['workspace'],
      canWiden: false,
    });
  });
});

describe('parsing and filtering', () => {
  it('keeps Istanbul and estimated CRAP >= 30 plus non-CRAP complexity findings inside changed files', () => {
    const findings: HealthFinding[] = [
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: 'unescapeStringBody',
        line: 61,
        cyclomatic: 7,
        cognitive: 8,
        line_count: 17,
        crap: 56,
        coverage_pct: 0,
        coverage_source: 'istanbul',
        exceeded: 'crap',
      },
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: 'combinedCognitiveCrap',
        line: 75,
        cyclomatic: 5,
        cognitive: 16,
        line_count: 18,
        crap: 30,
        coverage_pct: 0,
        coverage_source: 'istanbul',
        exceeded: 'cognitive_crap',
      },
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: 'combinedCyclomaticCrap',
        line: 82,
        cyclomatic: 21,
        cognitive: 6,
        line_count: 22,
        crap: 462,
        coverage_pct: 0,
        coverage_source: 'istanbul',
        exceeded: 'cyclomatic_crap',
      },
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: '#privateEstimated',
        line: 90,
        cyclomatic: 7,
        cognitive: 4,
        line_count: 10,
        crap: 56,
        coverage_source: 'estimated',
        exceeded: 'crap',
      },
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: 'cognitiveOnly',
        line: 105,
        cyclomatic: 14,
        cognitive: 18,
        line_count: 28,
        exceeded: 'cognitive',
      },
      {
        path: 'packages/diagram-zenuml/src/parser/builder.ts',
        name: 'belowCrapThreshold',
        line: 120,
        cyclomatic: 5,
        cognitive: 3,
        line_count: 9,
        crap: 20,
        coverage_pct: 50,
        coverage_source: 'istanbul',
        exceeded: 'crap',
      },
      {
        path: 'packages/other/src/unchanged.ts',
        name: 'otherFn',
        line: 10,
        cyclomatic: 9,
        cognitive: 6,
        line_count: 20,
        crap: 90,
        coverage_pct: 0,
        coverage_source: 'istanbul',
        exceeded: 'crap',
      },
    ];
    expect(
      filterCrapFindings(findings, new Set(['packages/diagram-zenuml/src/parser/builder.ts']))
    ).toEqual([findings[0], findings[1], findings[2], findings[3], findings[4]]);

    expect(
      complexCandidatePaths(
        [
          { path: 'a.ts', name: 'low', line: 1, cyclomatic: 4, cognitive: 2, line_count: 5 },
          { path: 'b.ts', name: 'high', line: 1, cyclomatic: 5, cognitive: 2, line_count: 8 },
          { path: 'c.ts', name: 'unchanged', line: 1, cyclomatic: 9, cognitive: 4, line_count: 10 },
        ],
        new Set(['a.ts', 'b.ts'])
      )
    ).toEqual(['b.ts']);
    expect(
      mergeHealthFindings(
        [
          {
            path: 'packages/mermaid-base/src/config-snapshot.ts',
            name: 'get',
            line: 296,
            cyclomatic: 12,
            cognitive: 16,
            line_count: 43,
            exceeded: 'cognitive',
          },
          {
            path: 'packages/diagram-zenuml/src/parser/builder.ts',
            name: 'combinedCognitiveCrap',
            line: 75,
            cyclomatic: 5,
            cognitive: 16,
            line_count: 18,
            exceeded: 'cognitive',
          },
        ],
        [findings[1]!]
      )
    ).toEqual([
      findings[1],
      {
        path: 'packages/mermaid-base/src/config-snapshot.ts',
        name: 'get',
        line: 296,
        cyclomatic: 12,
        cognitive: 16,
        line_count: 43,
        exceeded: 'cognitive',
      },
    ]);
  });

  it('parses dead-code baseline staleness, new issues, and missing health baseline paths', () => {
    expect(
      parseDeadCodeStaleness(
        JSON.stringify({ total_issues: 0, baseline_staleness: { stale_entries: 0 } }),
        0
      )
    ).toEqual({
      staleEntries: 0,
      deadCodeIssues: 0,
    });
    expect(
      parseDeadCodeStaleness(
        JSON.stringify({ total_issues: 2, baseline_staleness: { stale_entries: 3 } }),
        1
      )
    ).toEqual({
      staleEntries: 3,
      deadCodeIssues: 2,
    });
    expect(
      parseDeadCodeStaleness(
        JSON.stringify({ total_issues: 0, baseline_staleness: { stale_entries: 0 } }),
        2
      ).parseError
    ).toContain('code 2');
    expect(parseDeadCodeStaleness('not json', 1).parseError).toBeDefined();

    const healthJson = JSON.stringify({
      finding_counts: {
        'packages/dev/src/browser/explorer/tabs/code.ts': { crap_high: { count: 1 } },
        'packages/dev/src/browser/explorer/viewer.ts': { crap_moderate: { count: 4 } },
      },
      runtime_coverage_findings: [
        'packages/core/src/deleted.ts:foo',
        'packages/dev/src/browser/explorer/viewer.ts:bar',
      ],
      target_keys: [
        'packages/mermaid/src/registry.ts:high impact',
        'packages/dev/src/browser/explorer/viewer.ts:complexity',
      ],
    });
    const existing = new Set(['packages/dev/src/browser/explorer/viewer.ts']);
    expect(findMissingHealthBaselinePaths(healthJson, (p) => existing.has(p))).toEqual({
      missingFiles: [
        'packages/core/src/deleted.ts',
        'packages/dev/src/browser/explorer/tabs/code.ts',
        'packages/mermaid/src/registry.ts',
      ],
    });
    expect(findMissingHealthBaselinePaths('not json', () => true).parseError).toBeDefined();
  });

  it('parses health findings and dupes reports safely', () => {
    expect(parseHealthFindings('', 0).error).toBeDefined();
    expect(parseHealthFindings('{}', 0).error).toContain('findings');
    expect(parseHealthFindings('{"findings":[]}', 2).error).toContain('code 2');
    expect(
      parseHealthFindings(
        JSON.stringify({
          findings: [
            { path: 'a.ts', name: 'fn', line: 1, cyclomatic: 5, cognitive: 2, line_count: 5 },
          ],
        }),
        1
      )
    ).toEqual({
      findings: [{ path: 'a.ts', name: 'fn', line: 1, cyclomatic: 5, cognitive: 2, line_count: 5 }],
    });

    const dupes = parseDupesReport(
      JSON.stringify({
        clone_groups: [
          {
            line_count: 9,
            token_count: 60,
            instances: [
              { file: 'a.ts', start_line: 1, end_line: 9 },
              { file: 'b.ts', start_line: 20, end_line: 28 },
            ],
          },
        ],
        baseline_staleness: { stale_entries: 2 },
      }),
      1
    );
    expect(dupes).toEqual({
      passed: false,
      cloneGroups: [
        {
          line_count: 9,
          token_count: 60,
          instances: [
            { file: 'a.ts', start_line: 1, end_line: 9 },
            { file: 'b.ts', start_line: 20, end_line: 28 },
          ],
        },
      ],
      staleEntries: 2,
    });
    expect(parseDupesReport('not json', 1).parseError).toBeDefined();
  });
});

describe('formatAnnotations and formatPrComment', () => {
  it('renders resolved comment when passing and actionable tables + annotations when failing', () => {
    const passReport: FallowPrReport = {
      passed: true,
      base: 'HEAD^1',
      auditPassed: true,
      auditSummary: '',
      dupes: { passed: true, cloneGroups: [], staleEntries: 0 },
      crapFindings: [],
      crapSkipped: true,
      elapsedSeconds: 4.2,
    };
    const passMd = formatPrComment(passReport);
    expect(passMd).toContain(PR_COMMENT_MARKER);
    expect(passMd).toContain('passed');
    expect(formatAnnotations(passReport)).toEqual([]);

    const failReport: FallowPrReport = {
      passed: false,
      base: 'HEAD^1',
      auditPassed: false,
      auditSummary: 'Unused export `foo` in `a.ts`',
      dupes: {
        passed: false,
        cloneGroups: [
          {
            line_count: 10,
            token_count: 75,
            instances: [
              { file: 'a.ts', start_line: 1, end_line: 10 },
              { file: 'b.ts', start_line: 5, end_line: 14 },
            ],
          },
        ],
        staleEntries: 1,
      },
      baseline: {
        passed: false,
        staleDeadCodeEntries: 2,
        deadCodeIssues: 1,
        missingHealthFiles: ['packages/dev/src/browser/explorer/tabs/code.ts'],
      },
      crapFindings: [
        {
          path: 'packages/diagram-zenuml/src/parser/builder.ts',
          name: 'unescapeStringBody',
          line: 61,
          cyclomatic: 7,
          cognitive: 8,
          line_count: 17,
          crap: 56,
          coverage_pct: 0,
          coverage_source: 'istanbul',
          exceeded: 'crap',
        },
        {
          path: 'packages/dev/src/browser/explorer/tabs/editor.ts',
          name: '#previewState',
          line: 465,
          cyclomatic: 9,
          cognitive: 4,
          line_count: 9,
          crap: 90,
          coverage_source: 'estimated',
          exceeded: 'crap',
        },
        {
          path: 'packages/dev/src/gallery.ts',
          name: 'buildGallery',
          line: 63,
          cyclomatic: 15,
          cognitive: 25,
          line_count: 40,
          exceeded: 'cognitive',
        },
      ],
      crapSkipped: false,
      elapsedSeconds: 12.3,
    };
    const failMd = formatPrComment(failReport);
    expect(failMd).toContain(PR_COMMENT_MARKER);
    expect(failMd).toContain('Unused export `foo`');
    expect(failMd).toContain('`a.ts:1-10`<br>`b.ts:5-14`');
    expect(failMd).toContain('Stale dupes baseline');
    expect(failMd).toContain('Dead-code / architecture issues not in baseline');
    expect(failMd).toContain('Stale dead-code baseline');
    expect(failMd).toContain('packages/dev/src/browser/explorer/tabs/code.ts');
    expect(failMd).toContain('`unescapeStringBody`');
    expect(failMd).toContain('`#previewState`');
    expect(failMd).toContain('| est. | **90** |');
    expect(failMd).toContain('| — |');
    expect(failMd).toContain('**56**');
    expect(failMd).toContain('tools/ci/fallow-pr-cli.ts');

    expect(formatAnnotations(failReport)).toEqual([
      '::error file=a.ts,line=1::Fallow duplication (10 lines, 75 tokens): a.ts:1-10, b.ts:5-14',
      '::error file=.fallow-baseline/dead-code.json,line=1::Fallow dead-code/architecture gate failed (1 issue(s) not in baseline)',
      '::error file=.fallow-baseline/dead-code.json,line=1::Fallow stale dead-code baseline (2 entry/entries no longer match)',
      '::error file=.fallow-baseline/health.json,line=1::Fallow stale health baseline: "packages/dev/src/browser/explorer/tabs/code.ts" no longer exists on disk',
      '::error file=packages/diagram-zenuml/src/parser/builder.ts,line=61::Fallow CRAP 56 >= 30 on unescapeStringBody (cyclomatic 7, coverage 0%)',
      '::error file=packages/dev/src/browser/explorer/tabs/editor.ts,line=465::Fallow CRAP 90 >= 30 on #previewState (cyclomatic 9, coverage est.)',
      '::error file=packages/dev/src/gallery.ts,line=63::Fallow complexity (cognitive) on buildGallery (cyclomatic 15, cognitive 25)',
    ]);

    const errorReport: FallowPrReport = {
      ...failReport,
      crapError: 'Vitest exited with code 1 without writing `coverage-final.json`.',
    };
    const errorMd = formatPrComment(errorReport);
    expect(errorMd).toContain('coverage measurement failed');
    expect(errorMd).toContain('CRAP coverage error');
    expect(formatPrComment(errorReport, 120)).toContain('_Truncated;');
    expect(formatPrComment(errorReport, Number.POSITIVE_INFINITY)).not.toContain('_Truncated;');

    expect(formatConsoleLine(passReport)).toBe(
      'fallow-pr: passed in 4.2 s (audit=ok, dupes=ok, baseline=ok, crap=0)\n'
    );
    expect(
      formatConsoleLine({
        ...passReport,
        crapNote: 'Scoped coverage exceeded 150 s PR budget; exact CRAP will be checked nightly.',
      })
    ).toBe(
      'fallow-pr: passed in 4.2 s (audit=ok, dupes=ok, baseline=ok, crap=skipped)\nfallow-pr: note: Scoped coverage exceeded 150 s PR budget; exact CRAP will be checked nightly.\n'
    );
    expect(formatConsoleLine(failReport)).toBe(
      'fallow-pr: failed in 12.3 s (audit=fail, dupes=fail, baseline=fail, crap=3)\n'
    );
    expect(formatConsoleLine(errorReport)).toContain('crap=error');

    expect(
      formatAnnotations({
        ...passReport,
        crapUnchecked: Array.from({ length: 10 }, (_, i) => `packages/pkg/src/f${i}.ts`),
      })
    ).toEqual([
      '::warning::Fallow PR CRAP coverage timed out before checking 10 file(s): packages/pkg/src/f0.ts, packages/pkg/src/f1.ts, packages/pkg/src/f2.ts, packages/pkg/src/f3.ts, packages/pkg/src/f4.ts, packages/pkg/src/f5.ts, packages/pkg/src/f6.ts, packages/pkg/src/f7.ts (+2 more)',
    ]);

    expect(
      formatConsoleLine({
        ...passReport,
        crapSkipped: false,
        crapUnchecked: ['packages/pkg/src/late.ts'],
        crapNote: 'Scoped coverage exceeded 210 s PR budget after checking 1/2 file(s).',
      })
    ).toBe(
      'fallow-pr: passed in 4.2 s (audit=ok, dupes=ok, baseline=ok, crap=partial)\nfallow-pr: note: Scoped coverage exceeded 210 s PR budget after checking 1/2 file(s).\n'
    );
    expect(
      formatPrComment({
        ...failReport,
        crapFindings: [],
        crapSkipped: false,
        crapUnchecked: ['packages/pkg/src/late.ts'],
      })
    ).toContain('⚠️ partial (1 file(s) unchecked after timeout)');
  });
});

describe('filterStaticPrivateCrapFindings and orphanStaticCrapPaths', () => {
  const sample: HealthFinding[] = [
    {
      path: 'packages/mermaid-base/src/registry.ts',
      name: '#find',
      line: 957,
      cyclomatic: 13,
      cognitive: 10,
      line_count: 21,
      crap: 49.5,
      coverage_tier: 'partial',
      coverage_source: 'estimated',
      exceeded: 'crap',
    },
    {
      path: 'packages/mermaid-base/src/registry.ts',
      name: '#small',
      line: 100,
      cyclomatic: 4,
      cognitive: 2,
      line_count: 8,
      crap: 7.5,
      coverage_tier: 'partial',
      coverage_source: 'estimated',
    },
    {
      path: 'packages/mermaid-base/src/registry.ts',
      name: 'namedMethod',
      line: 200,
      cyclomatic: 10,
      cognitive: 8,
      line_count: 20,
      crap: 31.6,
      coverage_tier: 'partial',
      coverage_source: 'estimated',
    },
    {
      path: 'packages/bench/src/cli/args.ts',
      name: 'parseArgs',
      line: 10,
      cyclomatic: 6,
      cognitive: 8,
      line_count: 32,
      crap: 42,
      coverage_tier: 'none',
      coverage_source: 'estimated',
      exceeded: 'crap',
    },
    {
      path: 'packages/conformance/src/sequence/v13.ts',
      name: 'rows',
      line: 103,
      cyclomatic: 14,
      cognitive: 12,
      line_count: 20,
      crap: 210,
      coverage_tier: 'none',
      coverage_source: 'estimated',
      exceeded: 'crap',
    },
    {
      path: 'packages/diagram-pie/src/generated/table.ts',
      name: 'gen',
      line: 1,
      cyclomatic: 10,
      cognitive: 10,
      line_count: 10,
      crap: 110,
      coverage_tier: 'none',
    },
  ];

  it('catches #private CRAP >= 30 only in changed files', () => {
    expect(
      filterStaticPrivateCrapFindings(
        sample,
        new Set(['packages/mermaid-base/src/registry.ts'])
      ).map((f) => f.name)
    ).toEqual(['#find']);
    expect(
      filterStaticPrivateCrapFindings(sample, new Set(['packages/diagram-pie/src/model.ts']))
    ).toEqual([]);
  });

  it('finds non-dynamic orphaned coverage_tier=none files with CRAP >= 30', () => {
    expect(orphanStaticCrapPaths(sample)).toEqual(['packages/bench/src/cli/args.ts']);
  });
});
