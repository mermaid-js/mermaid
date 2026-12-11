import { describe, expect, it } from 'vitest';
import {
  complexCandidatePaths,
  coveragePlan,
  filterCrapFindings,
  formatAnnotations,
  formatPrComment,
  isCrapCandidatePath,
  isFastCoverageSpec,
  parseCliArgs,
  parseDupesReport,
  parseHealthFindings,
  PR_COMMENT_MARKER,
  type FallowPrReport,
  type HealthFinding,
} from './fallow-pr.ts';

const CONFORMANCE_DIRS = ['flowchart', 'gantt', 'pie', 'tala', 'treeView', 'zenuml'];

describe('isCrapCandidatePath', () => {
  it('accepts production source files and excludes specs, fixtures, generated and docs', () => {
    expect(isCrapCandidatePath('packages/diagram-zenuml/src/parser/builder.ts')).toBe(true);
    expect(isCrapCandidatePath('tools/eslint-plugin/index.ts')).toBe(true);
    expect(isCrapCandidatePath('e2e/platform/harness/pack.ts')).toBe(true);

    expect(isCrapCandidatePath('packages/diagram-zenuml/src/parser/parse.spec.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/core/src/layout/__tests__/foo.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/diagram-pie/src/generated/table.ts')).toBe(false);
    expect(isCrapCandidatePath('tools/eslint-plugin/fixtures/foo.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/docs/guide/intro.ts')).toBe(false);
    expect(isCrapCandidatePath('packages/examples/src/demo.ts')).toBe(false);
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

  it('filters out slow fuzzing/DDLT specs from PR CRAP coverage targets', () => {
    expect(isFastCoverageSpec('packages/language-service/src/front-matter.spec.ts')).toBe(true);
    expect(isFastCoverageSpec('packages/language-service/src/property.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/core/src/layout/grid/grid.ddlt.spec.ts')).toBe(false);
    expect(isFastCoverageSpec('packages/core/src/svg/writer.ts')).toBe(false);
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
  it('filters only Istanbul-measured CRAP findings >= 30 inside changed files', () => {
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
        name: 'estimatedOnly',
        line: 90,
        cyclomatic: 7,
        cognitive: 4,
        line_count: 10,
        crap: 56,
        coverage_source: 'estimated',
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
    ).toEqual([findings[0], findings[1], findings[2]]);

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
      ],
      crapSkipped: false,
      elapsedSeconds: 12.3,
    };
    const failMd = formatPrComment(failReport);
    expect(failMd).toContain(PR_COMMENT_MARKER);
    expect(failMd).toContain('Unused export `foo`');
    expect(failMd).toContain('`a.ts:1-10`<br>`b.ts:5-14`');
    expect(failMd).toContain('Stale dupes baseline');
    expect(failMd).toContain('`unescapeStringBody`');
    expect(failMd).toContain('**56**');
    expect(failMd).toContain('tools/ci/fallow-pr-cli.ts');

    expect(formatAnnotations(failReport)).toEqual([
      '::error file=a.ts,line=1::Fallow duplication (10 lines, 75 tokens): a.ts:1-10, b.ts:5-14',
      '::error file=packages/diagram-zenuml/src/parser/builder.ts,line=61::Fallow CRAP 56 >= 30 on unescapeStringBody (cyclomatic 7, coverage 0%)',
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
  });
});
