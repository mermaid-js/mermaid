import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VERSION_PACKAGES, versionSource } from './version-file.ts';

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
});
