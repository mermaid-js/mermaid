import { expect, it } from 'vitest';
import oracle from './core-oracle.fixture.json' with { type: 'json' };
import { parseZenuml } from './index.ts';
import type { ZenumlStatement } from '../model.ts';
import { formatCreateLabel } from '../layout/measure.ts';

function flatten(statements: readonly ZenumlStatement[], depth = 0) {
  const result: { kind: string; from: string; to: string; label: string; depth: number }[] = [];
  for (const stmt of statements) {
    if (stmt.kind === 'fragment') {
      for (const section of stmt.sections) result.push(...flatten(section.statements, depth + 1));
    } else if ('from' in stmt) {
      const kind = stmt.kind === 'create' ? 'creation' : stmt.kind;
      const label =
        stmt.kind === 'sync'
          ? stmt.method + (stmt.args === undefined ? '' : `(${stmt.args})`)
          : stmt.kind === 'create'
            ? formatCreateLabel(stmt, false)
            : stmt.label;
      result.push({ kind, from: stmt.from, to: stmt.to, label, depth });
      if ('statements' in stmt) result.push(...flatten(stmt.statements, depth + 1));
    }
  }
  return result;
}

it.each(oracle)(
  'keeps Core semantics for $id through the hand-written parser',
  ({ source, expected }) => {
    const result = parseZenuml(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.model.participants.map(({ id, label }) => ({ id, label }))).toEqual(
      expected.participants
    );
    expect(
      result.model.groups.map(({ label, color, participants }) => ({ label, color, participants }))
    ).toEqual(expected.groups);
    expect(flatten(result.model.statements)).toEqual(
      expected.statements.map(({ kind, from, to, label, depth }) => ({
        kind,
        from,
        to,
        label,
        depth,
      }))
    );
  }
);
