import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  checkGenerated,
  checkGeneratedParallel,
  checkTasks,
  regenChecks,
  regenSteps,
  report,
  UNCHECKED_STEPS,
} from './check-generated.ts';
import { ROOT } from './diagrams.ts';
import { staticSteps } from './parallel.ts';

const scripts = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

describe('the generated-files check (#694)', () => {
  it('has a check for every step of `pnpm regen`', () => {
    const steps = regenSteps(scripts.regen!);
    expect(steps.length).toBeGreaterThanOrEqual(8);
    // A new regen step fails here until `check-generated.ts` knows how to check it.
    const checks = regenChecks(scripts.regen!);
    expect(checks.map((c) => c.step)).toEqual(steps.filter((s) => !UNCHECKED_STEPS.has(s)));
    expect([...UNCHECKED_STEPS]).toEqual(['pnpm install']);
    for (const { step, check } of checks) expect(check, step).not.toBe(step);
  });

  it('rejects a regen step it has no check for', () => {
    expect(() => regenChecks('pnpm gen:config && pnpm gen:something-new')).toThrow(
      /pnpm gen:something-new/
    );
  });

  it('runs as part of `pnpm check:static`', () => {
    expect(staticSteps(scripts['check:static']!)).toContain(
      'tsx tools/workspace/check-generated-cli.ts'
    );
  });

  it('runs every check, and names each stale step and the command that fixes it', () => {
    const ran: string[] = [];
    const failures = checkGenerated(scripts.regen!, (command) => {
      ran.push(command);
      return !command.includes('gen:theme') && !command.includes('goldens.spec.ts');
    });
    expect(ran).toEqual(regenChecks(scripts.regen!).map((c) => c.check));
    expect(failures.map((f) => f.step)).toEqual([
      'pnpm gen:theme',
      'vitest run packages/language-service/src/goldens.spec.ts -t no-diagram -u',
    ]);
    const text = report(failures);
    expect(text).toContain('`pnpm gen:theme`');
    expect(text).toContain(
      '`vitest run packages/language-service/src/goldens.spec.ts -t no-diagram -u`'
    );
    expect(text).toContain('`pnpm regen`');
    expect(report([])).toBe('');
  });

  it('resolves every regen check into direct node tasks without pnpm wrappers', () => {
    const tasks = checkTasks(scripts.regen!, scripts, ROOT);
    expect(tasks.length).toBeGreaterThanOrEqual(8);
    expect(tasks.every((t) => t.command === process.execPath)).toBe(true);
    expect(tasks.map((t) => t.label)).toEqual(
      expect.arrayContaining([
        'tsx tools/workspace/sync-cli.ts --check',
        'pnpm gen:registry --check',
        'pnpm check:config',
        'pnpm gen:theme --check',
        'pnpm check:grammar',
        'packages/language-service-codemirror (gen --check)',
        'packages/language-service-monaco (gen --check)',
        'vitest run packages/language-service/src/goldens.spec.ts -t no-diagram',
      ])
    );
    const coveredSteps = new Set(tasks.map((t) => t.regenCheck.step));
    expect([...coveredSteps]).toEqual(regenChecks(scripts.regen!).map((c) => c.step));
  });

  it('runs checks in parallel and deduplicates repeated failures for a recursive step', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-generated-'));
    try {
      for (const pkg of ['language-service-a', 'language-service-b']) {
        mkdirSync(join(dir, 'packages', pkg), { recursive: true });
        writeFileSync(
          join(dir, 'packages', pkg, 'package.json'),
          JSON.stringify({ scripts: { gen: 'exit 1' } })
        );
      }
      const completed: string[] = [];
      const failures = await checkGeneratedParallel(
        'pnpm gen:config && pnpm gen:grammar && pnpm -r --filter "./packages/language-service-*" run gen',
        { 'check:config': 'true', 'check:grammar': 'false' },
        {
          root: dir,
          onDone: (result) => {
            completed.push(result.task.label);
          },
        }
      );
      expect(completed).toHaveLength(4);
      expect(failures.map((f) => f.step)).toEqual([
        'pnpm gen:grammar',
        'pnpm -r --filter "./packages/language-service-*" run gen',
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('.gitignore (#694)', () => {
  // `git check-ignore` answers for a path that does not exist, so nothing is written.
  const ignored = (path: string): boolean => {
    try {
      execFileSync('git', ['check-ignore', '-q', path], { cwd: ROOT });
      return true;
    } catch {
      return false;
    }
  };

  it('does not ignore a new file under a diagram package’s grammar/generated/', () => {
    expect(ignored('packages/diagram-zzdemo/grammar/generated/zzdemo.tokens.json')).toBe(false);
  });

  it('still ignores a generated/ folder nothing lists', () => {
    expect(ignored('packages/core/src/language/generated/ast.ts')).toBe(true);
  });
});

/** Each generator's own `--check`: it lists the stale files, names its step, and writes nothing. */
describe('emit (gen-config’s write-or-check)', async () => {
  const { emit } = await import('../gen-config/src/emit.ts');
  const scratch = mkdtempSync(join(tmpdir(), 'mermaid-emit-'));
  afterAll(() => rmSync(scratch, { recursive: true, force: true }));
  const fresh = join(scratch, 'fresh.ts');
  const stale = join(scratch, 'sub/stale.ts');
  writeFileSync(fresh, 'a\n');
  const files = new Map([
    [fresh, 'a\n'],
    [stale, 'b\n'],
  ]);

  it('--check reports the stale files and the step, and writes nothing', () => {
    const lines: string[] = [];
    expect(
      emit(files, {
        check: true,
        step: 'pnpm gen:x',
        log: (l) => {
          lines.push(l);
        },
      })
    ).toBe(false);
    expect(lines.join('')).toContain('run `pnpm gen:x`');
    expect(lines.join('')).toContain(stale);
    expect(lines.join('')).not.toContain(fresh);
    expect(() => readFileSync(stale)).toThrow(/ENOENT/);
  });

  it('writes the stale files otherwise, and then --check passes', () => {
    expect(emit(files, { check: false, step: 'pnpm gen:x', log: () => undefined })).toBe(true);
    expect(readFileSync(stale, 'utf8')).toBe('b\n');
    expect(emit(files, { check: true, step: 'pnpm gen:x', log: () => undefined })).toBe(true);
  });
});
