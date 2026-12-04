/**
 * The error-corpus snapshots (`<type>/__snapshots__/<type>-errors.md`, DESIGN §11, R-ERR-2): each
 * case's source with v12's message next to v13's. v12's message is read from the checked-in
 * snapshot, which holds the text the oracle's version gave (D863, D873, #1616); no v12 runs. v13's message is the
 * side the file snapshot compares.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { formatDiagnostic } from '@mermaid-js/core/parser-kit';
import type { Diagnostic } from '@mermaid-js/core/parser-kit';

/** One case of a snapshot: the source it shows and v12's message for it. */
export interface V12Case {
  source: string;
  v12: string;
}

const SECTION =
  /^## (.*)\n\n```mermaid\n([\s\S]*?)\n```\n\nv12:\n\n```text\n([\s\S]*?)\n```\n\nv13:/gm;

/** v12's message for each case of the snapshot at `file`, by case name. */
export function readV12Messages(file: string): Map<string, V12Case> {
  const cases = new Map<string, V12Case>();
  for (const [, name = '', source = '', v12 = ''] of readFileSync(file, 'utf8').matchAll(SECTION)) {
    expect(cases.has(name), `${file} holds case "${name}" twice`).toBe(false);
    cases.set(name, { source, v12 });
  }
  return cases;
}

/**
 * A digest of v12's messages, in case order. A spec writes its snapshot's digest as a literal, so
 * an edit to v12's side of the snapshot fails as a changed v12 would have.
 */
export function v12Digest(cases: ReadonlyMap<string, V12Case>): string {
  const hash = createHash('sha256');
  for (const [name, { v12 }] of cases) hash.update(`${name}\0${v12}\0`);
  return 'sha256:' + hash.digest('hex').slice(0, 16);
}

export interface ErrorCorpus {
  /** The snapshot's heading. */
  title: string;
  /** The corpus: a name and a source v12 rejects. */
  cases: readonly (readonly [name: string, source: string])[];
  /** v12's messages, from {@link readV12Messages}. */
  v12: ReadonlyMap<string, V12Case>;
  /** v13's diagnostics for a source. */
  parse: (source: string) => readonly Diagnostic[];
}

/**
 * The snapshot's text: every case with v12's message from the checked-in snapshot and v13's
 * errors. Fails when the snapshot lacks a case, shows a case with another source, or holds no
 * v12 message for it (v12 accepted it), and when v13 accepts a case.
 */
export function errorCorpusDocument({ title, cases, v12, parse }: ErrorCorpus): string {
  const parts = [`# ${title}`, ''];
  for (const [name, source] of cases) {
    const old = v12.get(name);
    expect(old, `the snapshot has no v12 message for "${name}"`).toBeDefined();
    expect(old?.source, `the snapshot shows another source for "${name}"`).toBe(source);
    expect(old?.v12, `v12 accepts ${name}`).not.toBe('');
    const errors = parse(source).filter((d) => d.severity === 'error');
    expect(errors.length, `v13 accepts ${name}`).toBeGreaterThan(0);
    parts.push(
      `## ${name}`,
      '',
      '```mermaid',
      source,
      '```',
      '',
      'v12:',
      '',
      '```text',
      old?.v12 ?? '',
      '```',
      '',
      'v13:',
      '',
      '```text',
      errors.map((d) => formatDiagnostic(source, d)).join('\n\n'),
      '```',
      ''
    );
  }
  expect([...v12.keys()], 'the snapshot holds cases the corpus lacks').toEqual(
    cases.map(([name]) => name)
  );
  return parts.join('\n');
}
