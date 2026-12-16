import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOCS_DEMO_DATA_PATH,
  VERSION_PACKAGES,
  updateDocsDemoVersion,
  versionSource,
} from './version-file.ts';

const root = join(import.meta.dirname, '..', '..', '..');

describe('release:sync-version', () => {
  it.each(VERSION_PACKAGES)(
    'writes packages/%s/src/version.ts exactly as checked in, so a sync after `changeset version` is the only diff',
    (dir) => {
      const { version } = JSON.parse(
        readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8')
      ) as { version: string };
      expect(readFileSync(join(root, 'packages', dir, 'src/version.ts'), 'utf8')).toBe(
        versionSource(version)
      );
    }
  );

  it('keeps the v13 docs demo site-data.json version in step with mermaid package.json', () => {
    const { version } = JSON.parse(
      readFileSync(join(root, 'packages/mermaid/package.json'), 'utf8')
    ) as { version: string };
    const siteData = readFileSync(join(root, DOCS_DEMO_DATA_PATH), 'utf8');
    expect(updateDocsDemoVersion(siteData, version)).toBe(siteData);
    const parsed = JSON.parse(siteData) as { versions: { v13: string } };
    expect(parsed.versions.v13).toBe(version);
  });

  it('strips +sha build metadata when updating site-data.json', () => {
    const sample = '{\n  "versions": {\n    "v12": "12.4.1",\n    "v13": "13.0.0-beta.6"\n  }\n}\n';
    expect(updateDocsDemoVersion(sample, '13.0.0-beta.7+abc1234')).toBe(
      '{\n  "versions": {\n    "v12": "12.4.1",\n    "v13": "13.0.0-beta.7"\n  }\n}\n'
    );
  });
});
