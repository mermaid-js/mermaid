/**
 * The e2e fixture discovery lives here; `e2e/helpers/mmd-snapshots.ts` re-exports it, and its
 * spec covers the discovery rules.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { supportsFormat } from 'mermaid';
import {
  DIAGRAMS_DIR,
  FIXTURE_FOLDER_TYPES,
  supportedFixtureFolders,
  supportedTypesOf,
} from './fixture-discovery.ts';
import { REPO_ROOT } from './fixtures.ts';

const SUPPORTED_TYPES = supportedTypesOf((type) => supportsFormat(type, 'svg'));

describe('fixture discovery', () => {
  it('knows which diagram types have a v13 package', () => {
    expect(SUPPORTED_TYPES.has('flowchart-v2')).toBe(true);
    expect(SUPPORTED_TYPES.has('pie')).toBe(true);
    expect(SUPPORTED_TYPES.has('bowtie')).toBe(true);
    expect(SUPPORTED_TYPES.has('gantt')).toBe(true);
    expect(SUPPORTED_TYPES.has('zenuml')).toBe(true);
    expect(SUPPORTED_TYPES.has('notADiagram')).toBe(false);
    // Every declared fixture folder now has a v13 package.
    const unported = Object.entries(FIXTURE_FOLDER_TYPES).filter(
      ([, types]) => types.length > 0 && types.every((t) => !supportsFormat(t, 'svg'))
    );
    expect(unported).toEqual([]);
  });

  it('lists the supported folders of the e2e root and omits unsupported ones', () => {
    const folders = supportedFixtureFolders({
      diagramsDir: join(REPO_ROOT, DIAGRAMS_DIR),
      supportedTypes: SUPPORTED_TYPES,
    });
    expect(folders).toContain('flowchart');
    expect(folders).toContain('pie');
    expect(folders).toContain('bowtie');
    expect(folders).toContain('gantt');
    expect(folders).toContain('zenuml');

    const withoutZenuml = supportedFixtureFolders({
      diagramsDir: join(REPO_ROOT, DIAGRAMS_DIR),
      supportedTypes: supportedTypesOf((type) => type !== 'zenuml' && supportsFormat(type, 'svg')),
    });
    expect(withoutZenuml).not.toContain('zenuml');
  });
});
