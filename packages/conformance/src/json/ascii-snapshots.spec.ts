import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';

// JSON diagram text output snapshots (#1532, D76, D842): the fruits and person samples and the
// arrays fixture, each in both charsets, through the public `format: 'ascii'` API, with the
// warnings the render gives. The files sit under `__snapshots__/ascii/` (`vitest -u` writes
// them; review the drawing before committing).

const FIXTURES = ['pr-check/fruits', 'pr-check/person-tb', 'baseline/arrays'] as const;

const CHARSETS = ['unicode', 'ascii'] as const;

describe('json text output snapshots (#1532)', () => {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  const cases = FIXTURES.flatMap((f) => CHARSETS.map((charset) => [f, charset] as const));

  it.each(cases)('%s in %s', async (fixture, charset) => {
    const source = readFileSync(join(REPO_ROOT, 'e2e/diagrams/json', `${fixture}.mmd`), 'utf8');
    const out = await m.render('mermaid-0', source, {
      format: 'ascii',
      config: { ascii: { charset } },
    });
    const warnings = out.warnings.map((w) => `${w.code}: ${w.message}`);
    const name = `${fixture.replaceAll('/', '-')}.${charset}.txt`;
    await expect([out.text, '', ...warnings, ''].join('\n')).toMatchFileSnapshot(
      join('__snapshots__', 'ascii', name)
    );
  });
});
