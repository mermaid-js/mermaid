import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { pendingChangesets } from './changesets.ts';

const root = join(import.meta.dirname, '..', '..', '..');
const json = (path: string) =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, unknown>;

interface Step {
  name?: string;
  if?: string;
  run?: string;
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Job {
  name?: string;
  if?: string;
  strategy?: { matrix?: Record<string, unknown> };
  env?: Record<string, string>;
  needs?: string | string[];
  environment?: string | { name: string };
  permissions?: Record<string, string>;
  container?: { image: string };
  steps: Step[];
}
const stepIndex = (j: Job, pattern: RegExp) => j.steps.findIndex((s) => pattern.test(s.run ?? ''));

describe('changesets (R-REL-1, R-REL-2)', () => {
  it('versions from develop, where the betas are released (D886), not master', () => {
    expect(json('.changeset/config.json').baseBranch).toBe('develop');
  });

  it('is in pre mode with tag beta (D886)', () => {
    const pre = json('.changeset/pre.json');
    expect(pre.mode).toBe('pre');
    expect(pre.tag).toBe('beta');
  });

  it('versions each package on its own; a change re-releases its dependents (v13/docs/RELEASING.md)', () => {
    expect(json('.changeset/config.json').fixed).toEqual([]);
    expect(json('.changeset/config.json').linked).toEqual([]);
    // Exact workspace ranges: Changesets bumps every dependent, so `mermaid` always ships the
    // newest set, and a pinned `mermaid` never floats onto another beta of its packages.
    for (const dir of [
      'mermaid',
      'mermaid-base',
      'mermaid-max',
      'layout-grid',
      'diagram-flowchart',
      'diagram-class',
      'diagram-er',
      'diagram-sequence',
      'plugin-interactions',
    ]) {
      const pkg = json(`packages/${dir}/package.json`) as {
        dependencies?: Record<string, string>;
        peerDependencies?: Record<string, string>;
      };
      for (const range of Object.values({ ...pkg.dependencies, ...pkg.peerDependencies }))
        expect(range, dir).toBe('workspace:*');
    }
  });

  it('does not version or tag private workspace packages', () => {
    expect(json('.changeset/config.json').privatePackages).toEqual({ version: false, tag: false });
  });

  it('gives every public package that has not been released a pending feat: changeset', () => {
    const released = Object.keys(json('.changeset/pre.json').initialVersions as object);
    const pending = pendingChangesets(root).map((id) =>
      readFileSync(join(root, '.changeset', `${id}.md`), 'utf8')
    );
    const unreleased = readdirSync(join(root, 'packages'))
      .filter((dir) => existsSync(join(root, 'packages', dir, 'package.json')))
      .map((dir) => json(`packages/${dir}/package.json`) as { name: string; private?: boolean })
      .filter((pkg) => pkg.private !== true && !released.includes(pkg.name))
      .map((pkg) => pkg.name);
    // Empty right after a release, when `changeset version` has added every package to pre.json.
    for (const name of unreleased) {
      const first = pending.filter(
        (md) => md.includes(`'${name}': `) && md.includes(`feat: first release of \`${name}\``)
      );
      expect(first.length, name).toBeGreaterThan(0);
    }
  });
});

describe('manual release workflow (v13/docs/RELEASING.md §5)', () => {
  const manual = parse(readFileSync(join(root, '.github/workflows/release-beta.yml'), 'utf8')) as {
    on: Record<string, { inputs?: Record<string, { default?: unknown }> } | undefined>;
    concurrency: { group: string };
    jobs: Record<string, Job>;
  };
  const r = manual.jobs.release!;
  const at = (pattern: RegExp) => stepIndex(r, pattern);

  it('is the only release workflow (D886)', () => {
    const releases = readdirSync(join(root, '.github/workflows')).filter((f) =>
      f.startsWith('release')
    );
    expect(releases).toEqual(['release-beta.yml']);
  });

  it('runs only when dispatched, as a dry run unless asked otherwise, one release at a time', () => {
    expect(Object.keys(manual.on)).toEqual(['workflow_dispatch']);
    expect(manual.on.workflow_dispatch?.inputs?.dry_run?.default).toBe(true);
    expect(manual.concurrency.group).toBe('release-v13');
    expect(r.environment).toBe('npm-alpha');
  });

  it('checks, versions, builds and rehearses before it pushes, publishes and tags', () => {
    expect(r.needs).toEqual(['lint', 'typecheck', 'tests']);
    const lintRuns = manual.jobs.lint!.steps.map((s) => s.run ?? '').join('\n');
    expect(lintRuns).toContain('pnpm lint');
    expect(lintRuns).toContain('check-generated-cli.ts');
    expect(lintRuns).toContain('pnpm lint:knip');
    expect(lintRuns).toContain('pnpm check:deps');
    expect(lintRuns).toContain('pnpm check:licenses');
    expect(manual.jobs.typecheck!.steps.some((s) => (s.run ?? '').includes('pnpm typecheck'))).toBe(
      true
    );
    expect(manual.jobs.tests!.steps.some((s) => (s.run ?? '').includes('pnpm test --shard='))).toBe(
      true
    );
    expect(Array.isArray(manual.jobs.tests!.strategy?.matrix?.shard)).toBe(true);
    // Only `release` needs secrets/environment approval, so required reviewers are prompted once.
    for (const id of ['lint', 'typecheck', 'tests']) {
      expect(manual.jobs[id]!.environment, id).toBeUndefined();
    }

    const order = [
      /pnpm release:preflight/,
      /pnpm changeset version/,
      /pnpm release:sync-version/,
      /pnpm build/,
      /pnpm release:rehearse/,
      /git push origin HEAD:"\$GITHUB_REF_NAME"/,
      /pnpm release:publish --target public/,
      /pnpm changeset tag/,
    ].map(at);
    expect(order.every((i) => i >= 0)).toBe(true);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThanOrEqual(order[i - 1]!);
    expect(r.steps[at(/git push origin HEAD/)]!.env?.HUSKY).toBe('0');
  });

  it('sets a git identity before versioning and tagging, and checks the tags reached origin', () => {
    const identity = at(/git config user\.email/);
    expect(identity).toBeGreaterThanOrEqual(0);
    expect(identity).toBeLessThan(at(/pnpm changeset version/));
    const tag = r.steps[at(/pnpm changeset tag/)]!;
    expect(tag.run).toMatch(/git rev-parse -q --verify "refs\/tags\/\$t"/);
    expect(tag.run).toMatch(/git ls-remote --exit-code --tags origin/);
  });

  it('fails the publish step when release:publish fails, so nothing is tagged (pipefail)', () => {
    const publish = r.steps[at(/pnpm release:publish/)]!.run!;
    expect(publish).toMatch(/^set -o pipefail$/m);
    expect(publish).toMatch(/\| tee "\$RUNNER_TEMP\/publish\.log" \|\| status=\$\?/);
    expect(publish.trim().split('\n').at(-1)).toBe('exit "$status"');
  });

  it('pushes and tags only outside a dry run, and the publish honours it', () => {
    expect(r.steps[at(/git push origin HEAD/)]!.if).toContain('!inputs.dry_run');
    expect(r.steps[at(/pnpm changeset tag/)]!.if).toContain('!inputs.dry_run');
    const publish = r.steps[at(/pnpm release:publish/)]!;
    expect(publish.run).toContain('$DRY_RUN');
    expect(publish.env?.DRY_RUN).toContain('--dry-run');
  });

  it('publishes with the npm token, without provenance (private repository), gate reason given', () => {
    const publish = r.steps[at(/pnpm release:publish/)]!.run!;
    expect(publish).toContain('--no-provenance');
    expect(publish).toContain('--skip-gate "$GATE_REASON"');
    expect((r as Job & { env?: Record<string, string> }).env?.NODE_AUTH_TOKEN).toBe(
      '${{ secrets.NPM_TOKEN }}'
    );
    expect(r.permissions?.['id-token']).toBeUndefined();
    for (const s of r.steps) {
      expect(s.run ?? '').not.toMatch(/\bnpm publish\b|\bpnpm publish\b|changeset publish/);
      expect(s.run ?? '').not.toMatch(/--tag latest|dist-tag/);
    }
  });
});

describe('workflow branches (R-REL-1)', () => {
  const wf = (name: string) =>
    parse(readFileSync(join(root, '.github/workflows', name), 'utf8')) as {
      on: Record<string, { branches?: string[]; 'branches-ignore'?: string[] } | null>;
      jobs: Record<string, Job>;
    };

  const argosUpload = (name: string) =>
    wf(name).jobs.visual!.steps.find((s) => (s.run ?? '').includes('argos-upload.sh'));

  it('compares Argos screenshots with the baseline of develop, the v13 branch (D885)', () => {
    expect(argosUpload('ci.yml')?.env?.ARGOS_REFERENCE_BRANCH).toBe('develop');
    expect(argosUpload('visual-nightly.yml')?.env?.ARGOS_REFERENCE_BRANCH).toBe('develop');
  });

  it('runs on develop only, not on the old mermaid-v13 branch (D885)', () => {
    for (const name of ['ci.yml', 'actionlint.yml']) {
      expect(wf(name).on.push?.branches).toEqual(['develop']);
    }
    for (const name of readdirSync(join(root, '.github/workflows'))) {
      expect(readFileSync(join(root, '.github/workflows', name), 'utf8')).not.toMatch(
        /refs\/heads\/mermaid-v13|\[[^\]\n]*\bmermaid-v13\b[^\]\n]*\]/
      );
    }
  });

  it('runs two fixture tiers on a PR and every tier at night, as two Argos builds (D631)', () => {
    const tiers = (name: string) => wf(name).jobs.visual!.env?.MERMAID_E2E_FIXTURE_TIER;
    expect(tiers('ci.yml')).toBe('pr-check,baseline');
    expect(tiers('visual-nightly.yml')).toBeUndefined();
    expect(argosUpload('ci.yml')?.env?.ARGOS_BUILD_NAME).toBeUndefined();
    expect(argosUpload('visual-nightly.yml')?.env?.ARGOS_BUILD_NAME).toBe('nightly');
  });

  it('keeps the nightly in Argos monitoring mode, so its differences wait for review (D703)', () => {
    expect(argosUpload('visual-nightly.yml')?.env?.ARGOS_MODE).toBe('monitoring');
    // The PR and push builds stay in CI mode: the push build is the PRs' baseline.
    expect(argosUpload('ci.yml')?.env?.ARGOS_MODE).toBeUndefined();
  });

  it('photographs a PR by scope: a subset build for what changed, a skip for nothing (D632, D944)', () => {
    const steps = wf('ci.yml').jobs.visual!.steps;
    const checkout = steps.find((s) => (s.uses ?? '').startsWith('actions/checkout@'));
    expect(checkout?.with?.['fetch-depth']).toBe("${{ github.event_name == 'push' && 35 || 2 }}");
    const scope = steps.findIndex((s) => (s.run ?? '').includes('visual:scope'));
    const playwright = steps.findIndex((s) => (s.run ?? '').includes('playwright test'));
    expect(scope).toBeGreaterThan(-1);
    expect(scope).toBeLessThan(playwright);
    expect(steps[playwright]!.env?.MERMAID_E2E_FIXTURE_LIST).toBe(
      '${{ steps.scope.outputs.list }}'
    );
    // 'true' or 'false': the Argos CLI reads an empty value as true.
    expect(argosUpload('ci.yml')?.env?.ARGOS_SUBSET).toBe(
      "${{ steps.scope.outputs.mode == 'subset' }}"
    );
    const skip = steps.find((s) => (s.run ?? '').includes('argos skip'));
    expect(skip?.if).toContain("steps.scope.outputs.mode == 'skip'");
    // The nightly is the safety net: never a subset, never uses Node SVG hashing; only skips
    // scheduled runs when HEAD already has a nightly build or only non-rendering files changed.
    const nightly = wf('visual-nightly.yml').jobs.visual!.steps;
    const nightlyCheckout = nightly.find((s) => (s.uses ?? '').startsWith('actions/checkout@'));
    expect(nightlyCheckout?.with?.['fetch-depth']).toBe(
      "${{ github.event_name == 'schedule' && 35 || 1 }}"
    );
    expect(nightly.some((s) => (s.run ?? '').includes('visual:scope'))).toBe(false);
    expect(nightly.some((s) => (s.run ?? '').includes('visual:nightly-scope'))).toBe(true);
    expect(argosUpload('visual-nightly.yml')?.env?.ARGOS_SUBSET).toBeUndefined();
    expect(argosUpload('visual-nightly.yml')?.if).toContain("steps.scope.outputs.mode != 'skip'");
  });

  it('lets a docs-only change skip every job but lint and the docs tests', () => {
    const jobs = wf('ci.yml').jobs;
    const codeOnly = "${{ needs.changes.outputs.scope == 'code' }}";
    for (const id of [
      'typecheck',
      'build',
      'structure',
      'bench',
      'e2e-platform',
      'e2e-rest',
      'dom-adapter',
      'smoke-render',
      'smoke-render-chromium',
    ]) {
      expect(jobs[id]!.if, id).toBe(codeOnly);
      expect(jobs[id]!.needs, id).toBe('changes');
    }
    expect(jobs['related-tests']!.needs).toBe('changes');
    expect(jobs['related-tests']!.if).toBe("${{ needs.changes.outputs.tests == 'related' }}");
    expect(jobs.tests!.needs).toEqual(['changes', 'related-tests']);
    expect(jobs.tests!.if).toBe(
      "${{ !failure() && !cancelled() && needs.changes.outputs.scope == 'code' }}"
    );
    expect(jobs.lint!.if).toBeUndefined();
    // Whenever the Scope job names readers: a docs run, or a related run with docs beside source.
    expect(jobs['docs-tests']!.if).toBe("${{ needs.changes.outputs.readers != '' }}");
    // The required check fails when the scope was not decided, whatever was skipped.
    expect(jobs.checks!.needs).toContain('changes');
    expect(jobs.checks!.steps[0]!.run).toContain('"$SCOPE" != "success"');
  });

  it('gives every job a docs run can skip a fixed name, so a skipped required check still reports', () => {
    // GitHub does not expand a skipped job's name: a matrix job, or a name with an expression,
    // reports the expression text, and a required check of that name never gets a status
    // (#8980, #9009 waited on `Platform specs` and `Browser and dev explorer specs`).
    const jobs = wf('ci.yml').jobs;
    for (const [id, ciJob] of Object.entries(jobs)) {
      if (!(ciJob.if ?? '').includes('needs.changes.outputs')) continue;
      if (id === 'tests' || id === 'docs-tests') continue; // not required checks; `Check and build` gates them
      expect(ciJob.strategy?.matrix, id).toBeUndefined();
      expect(ciJob.name, id).toBeDefined();
      expect(ciJob.name, id).not.toContain('${{');
    }
    expect(jobs['e2e-platform']!.name).toBe('Platform specs');
    expect(jobs['e2e-rest']!.name).toBe('Browser and dev explorer specs');
  });

  it('runs every e2e spec once, across the two parts (#982)', () => {
    const jobs = wf('ci.yml').jobs;
    expect(jobs['e2e-platform']!.env?.E2E_PART).toBe('platform');
    expect(jobs['e2e-rest']!.env?.E2E_PART).toBe('rest');
  });

  it('runs only the related unit tests when the Scope job says so, and never none (D637)', () => {
    const jobs = wf('ci.yml').jobs;
    const run = jobs.tests!.steps.find((s) => (s.run ?? '').includes('pnpm test'))!;
    expect(run.env?.TESTS).toBe(
      "${{ needs.changes.outputs.tests == 'related' && needs.related-tests.outputs.tests || needs.changes.outputs.tests }}"
    );
    expect(run.env?.TEST_FILES).toBe('${{ needs.related-tests.outputs.test_files }}');
    // The filtered run needs both the mode and a list; anything else is the full run.
    expect(run.run).toContain('[ "$TESTS" = "related" ] && [ -n "$TEST_FILES" ]');
    expect(run.run).toContain('pnpm test --shard="$SHARD" $REPORT\n');
    // REPORT only adds the JSON report of the shard balance (#984), never a file filter.
    expect(run.env?.REPORT).toBe(
      '--reporter=default --reporter=json --outputFile.json=unit-durations.json'
    );
  });

  it('keeps the specs that take no screenshots out of the visual job', () => {
    const run = (jobId: string) =>
      wf('ci.yml')
        .jobs[jobId]!.steps.map((s) => s.run ?? '')
        .join('\n');
    expect(run('visual')).toContain('playwright test rendering/mmd-snapshots.spec.ts');
    expect(run('visual')).not.toContain('pnpm e2e');
    for (const id of ['e2e-platform', 'e2e-rest']) {
      expect(run(id), id).toContain('pnpm e2e --grep-invert "mmd snapshots"');
    }
  });

  it('runs the browser jobs in the Playwright image of the pinned version, installing no browser (#993)', () => {
    const jobs = wf('ci.yml').jobs;
    const pinned = (json('package.json').devDependencies as Record<string, string>)[
      '@playwright/test'
    ]!.replace(/^\^/, '');
    for (const id of [
      'visual',
      'e2e-platform',
      'e2e-rest',
      'dom-adapter',
      'smoke-render-chromium',
    ]) {
      expect(jobs[id]!.container?.image, id).toBe(`mcr.microsoft.com/playwright:v${pinned}-noble`);
      const runs = jobs[id]!.steps.map((s) => s.run ?? '').join('\n');
      expect(runs, id).not.toContain('playwright install');
    }
  });

  it('posts bench and structural audit comments on fork PRs via workflow_run without checking out PR code', () => {
    const forkComments = wf('fork-pr-comments.yml') as {
      on: { workflow_run?: { workflows?: string[]; types?: string[] } };
      permissions?: Record<string, string>;
      jobs: Record<string, Job>;
    };
    expect(forkComments.on.workflow_run?.workflows).toEqual(['CI']);
    expect(forkComments.on.workflow_run?.types).toEqual(['completed']);
    expect(forkComments.permissions).toEqual({});

    const job = forkComments.jobs.comment!;
    expect(job.if).toContain("github.event.workflow_run.event == 'pull_request'");
    expect(job.if).toContain(
      'github.event.workflow_run.head_repository.full_name != github.repository'
    );
    expect(job.permissions).toEqual({ actions: 'read', 'pull-requests': 'write' });

    for (const step of job.steps) {
      expect(step.uses ?? '').not.toContain('actions/checkout');
      expect(step.run).toBeUndefined();
      if (step.uses) {
        expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
      }
    }

    const downloads = job.steps.filter((s) =>
      (s.uses ?? '').startsWith('actions/download-artifact@')
    );
    expect(downloads.map((s) => s.with?.name)).toEqual(['bench-report', 'fallow-pr-summary']);
    for (const step of downloads) {
      expect(step.with?.['run-id']).toBe('${{ github.event.workflow_run.id }}');
    }

    const structureUpload = wf('ci.yml').jobs.structure!.steps.find(
      (s) =>
        (s.uses ?? '').startsWith('actions/upload-artifact@') &&
        s.with?.name === 'fallow-pr-summary'
    );
    expect(structureUpload?.if).toContain(
      'github.event.pull_request.head.repo.full_name != github.repository'
    );
    expect(structureUpload?.with?.path).toBe('fallow-pr-summary.md');
  });
});
