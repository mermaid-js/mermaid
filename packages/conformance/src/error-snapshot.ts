/**
 * The error-corpus snapshots (`<type>/__snapshots__/<type>-errors.md`, DESIGN §11, R-ERR-2): each
 * case's source with v13's diagnostics for it, as `formatDiagnostic` prints them. The snapshot is
 * the reference (D658): a message that changes shows in the file's diff and is reviewed there.
 */
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { formatDiagnostic } from '@mermaid-js/core/parser-kit';
import type { Diagnostic } from '@mermaid-js/core/parser-kit';

const SECTION = /^## (.*)\n\n```mermaid\n([\s\S]*?)\n```\n\n```text\n/gm;

/** The source of each case of the snapshot at `file`, by case name. */
export function readErrorCases(file: string): Map<string, string> {
  const cases = new Map<string, string>();
  for (const [, name = '', source = ''] of readFileSync(file, 'utf8').matchAll(SECTION)) {
    expect(cases.has(name), `${file} holds case "${name}" twice`).toBe(false);
    cases.set(name, source);
  }
  return cases;
}

export interface ErrorCorpus {
  /** The snapshot's heading. */
  title: string;
  /** The corpus: a name and a source that is rejected. */
  cases: readonly (readonly [name: string, source: string])[];
  /** v13's diagnostics for a source. */
  parse: (source: string) => readonly Diagnostic[];
}

/** The snapshot's text: every case with its errors. Fails when a case is accepted. */
export function errorCorpusDocument({ title, cases, parse }: ErrorCorpus): string {
  const parts = [`# ${title}`, ''];
  for (const [name, source] of cases) {
    const errors = parse(source).filter((d) => d.severity === 'error');
    expect(errors.length, `${name} is accepted`).toBeGreaterThan(0);
    parts.push(
      `## ${name}`,
      '',
      '```mermaid',
      source,
      '```',
      '',
      '```text',
      errors.map((d) => formatDiagnostic(source, d)).join('\n\n'),
      '```',
      ''
    );
  }
  return parts.join('\n');
}
