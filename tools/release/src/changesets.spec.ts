import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pendingChangesets } from './changesets.ts';

function changesetDir(
  files: Record<string, string>,
  pre?: { mode: string; consumed: string[] }
): string {
  const root = mkdtempSync(join(tmpdir(), 'changesets-'));
  mkdirSync(join(root, '.changeset'));
  writeFileSync(join(root, '.changeset', 'config.json'), '{}');
  writeFileSync(join(root, '.changeset', 'README.md'), '# Changesets');
  if (pre !== undefined)
    writeFileSync(
      join(root, '.changeset', 'pre.json'),
      JSON.stringify({ mode: pre.mode, tag: 'beta', initialVersions: {}, changesets: pre.consumed })
    );
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(root, '.changeset', name), body);
  return root;
}

const bump = "---\n'mermaid': patch\n---\n\nfix: x\n";

describe('pending changesets (R-REL-2)', () => {
  it('counts every changeset file when there is no pre.json', () => {
    const root = changesetDir({ 'old-one.md': bump, 'new-one.md': bump });
    expect(pendingChangesets(root)).toEqual(['new-one', 'old-one']);
  });

  it('counts every changeset file while pre mode is being left: the release consumes them all', () => {
    const root = changesetDir(
      { 'old-one.md': bump, 'new-one.md': bump },
      { mode: 'exit', consumed: ['old-one'] }
    );
    expect(pendingChangesets(root)).toEqual(['new-one', 'old-one']);
  });

  it('counts only changesets that pre mode has not consumed yet', () => {
    const root = changesetDir(
      { 'old-one.md': bump, 'new-one.md': bump },
      { mode: 'pre', consumed: ['old-one'] }
    );
    expect(pendingChangesets(root)).toEqual(['new-one']);
  });
});
