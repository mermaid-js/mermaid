import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { previewDirectories } from './preview.ts';

describe('preview packages (D886)', () => {
  it('unpacks each package as packed for npm into a directory of its own, whatever its version', async () => {
    const fake = mkdtempSync(join(tmpdir(), 'preview-root-'));
    const dir = join(fake, 'packages', 'diagram-x');
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({
        name: '@mermaid-js/diagram-x',
        // An alpha: a preview is addressed by its commit, so the release-version gate does not apply.
        version: '13.0.0-alpha.1',
        files: ['dist'],
        exports: { '.': { 'mermaid-source': './src/index.ts', default: './dist/index.js' } },
      })
    );
    // The workspace's hook, as `pnpm pack` finds it in a package of this repository.
    writeFileSync(
      join(dir, '.pnpmfile.cjs'),
      `module.exports = require(${JSON.stringify(join(import.meta.dirname, '..', '..', '..', '.pnpmfile.cjs'))});\n`
    );
    writeFileSync(join(dir, 'dist', 'index.js'), 'export {};\n');
    const out = mkdtempSync(join(tmpdir(), 'preview-out-'));

    const dirs = await previewDirectories(fake, out);

    expect(dirs).toEqual([join(out, '00')]);
    const manifest = JSON.parse(readFileSync(join(dirs[0]!, 'package.json'), 'utf8')) as {
      name: string;
      exports: unknown;
    };
    expect(manifest.name).toBe('@mermaid-js/diagram-x');
    expect(JSON.stringify(manifest.exports)).not.toContain('mermaid-source');
    expect(existsSync(join(dirs[0]!, 'dist', 'index.js'))).toBe(true);
    // A second run into the same directory would leave stale files behind.
    await expect(previewDirectories(fake, out)).rejects.toThrow(/not empty/);
  });
});
