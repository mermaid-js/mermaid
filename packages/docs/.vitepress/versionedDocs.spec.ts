import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getLlmsSections } from './llmsTxt.js';
import {
  assembleVersionedSite,
  buildVersionsManifest,
  getArchivedMajors,
  getArchivedVersionNavItems,
  getArchivedVersionSidebarItems,
  parseMajorVersion,
  patchLegacyHeaderDomainRules,
  patchLegacyVitepressConfig,
  postProcessArchivedHtml,
  postProcessArchivedJs,
  resolveArchivedVersions,
  resolveLatestTagForMajor,
} from './versionedDocs.js';

const tempDirs: string[] = [];

const makeTempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'mermaid-versioned-docs-'));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('versionedDocs', () => {
  describe('parseMajorVersion', () => {
    it('parses major version from release, prerelease, and build-metadata versions', () => {
      expect(parseMajorVersion('13.0.0')).toBe(13);
      expect(parseMajorVersion('13.0.0-beta.8')).toBe(13);
      expect(parseMajorVersion('13.0.0+4a84602')).toBe(13);
      expect(parseMajorVersion('v12.4.1')).toBe(12);
    });

    it('throws on invalid version strings', () => {
      expect(() => parseMajorVersion('invalid')).toThrow(/Invalid version/);
    });
  });

  describe('getArchivedMajors', () => {
    it('returns descending majors down to v10 for v13', () => {
      expect(getArchivedMajors('13.0.0')).toEqual([12, 11, 10]);
    });

    it('automatically includes v13 once v14 becomes the current major', () => {
      expect(getArchivedMajors('14.1.0')).toEqual([13, 12, 11, 10]);
    });

    it('returns empty list when current major equals minMajor', () => {
      expect(getArchivedMajors('10.9.8')).toEqual([]);
    });
  });

  describe('resolveLatestTagForMajor', () => {
    const sampleTags = [
      '@mermaid-js/core@12.9.9',
      'mermaid@13.0.0',
      'mermaid@13.0.0-beta.8',
      'mermaid@12.0.0',
      'mermaid@12.4.0',
      'mermaid@12.4.1',
      'mermaid@12.5.0-alpha.1',
      'mermaid@11.9.9',
      'mermaid@11.17.2',
      'v11.0.0',
      'v10.9.4',
      'v10.9.8',
      'v10.10.0-rc.1',
      'v9.4.3',
    ];

    it('picks the highest stable semver tag for mermaid@<major>.* tags', () => {
      expect(resolveLatestTagForMajor(sampleTags, 12)).toEqual({
        tag: 'mermaid@12.4.1',
        version: '12.4.1',
      });
    });

    it('compares minor and patch numerically rather than lexicographically', () => {
      expect(resolveLatestTagForMajor(sampleTags, 11)).toEqual({
        tag: 'mermaid@11.17.2',
        version: '11.17.2',
      });
    });

    it('supports legacy v<major>.<minor>.<patch> tags and ignores prereleases', () => {
      expect(resolveLatestTagForMajor(sampleTags, 10)).toEqual({
        tag: 'v10.9.8',
        version: '10.9.8',
      });
    });

    it('prefers mermaid@X.Y.Z over vX.Y.Z when both exist for the same version', () => {
      expect(resolveLatestTagForMajor(['v12.4.1', 'mermaid@12.4.1'], 12)).toEqual({
        tag: 'mermaid@12.4.1',
        version: '12.4.1',
      });
    });

    it('returns undefined when no stable tag exists for that major', () => {
      expect(resolveLatestTagForMajor(sampleTags, 15)).toBeUndefined();
    });
  });

  describe('resolveArchivedVersions', () => {
    it('resolves descriptors with path and mermaid.js.org URL for each available archived major', () => {
      const tags = ['mermaid@12.4.1', 'mermaid@11.17.2', 'v10.9.8'];
      expect(resolveArchivedVersions(tags, '13.0.0')).toEqual([
        {
          major: 12,
          version: '12.4.1',
          tag: 'mermaid@12.4.1',
          path: '/v12/',
          url: 'https://mermaid.js.org/v12/',
        },
        {
          major: 11,
          version: '11.17.2',
          tag: 'mermaid@11.17.2',
          path: '/v11/',
          url: 'https://mermaid.js.org/v11/',
        },
        {
          major: 10,
          version: '10.9.8',
          tag: 'v10.9.8',
          path: '/v10/',
          url: 'https://mermaid.js.org/v10/',
        },
      ]);
    });
  });

  describe('mermaid.js.org-only nav and sidebar items', () => {
    it('returns same-tab version links on mermaid.js.org', () => {
      expect(getArchivedVersionNavItems('13.0.0', 'mermaid.js.org')).toEqual([
        {
          text: 'v12 Docs',
          link: 'https://mermaid.js.org/v12/',
          target: '_self',
          noIcon: true,
        },
        {
          text: 'v11 Docs',
          link: 'https://mermaid.js.org/v11/',
          target: '_self',
          noIcon: true,
        },
        {
          text: 'v10 Docs',
          link: 'https://mermaid.js.org/v10/',
          target: '_self',
          noIcon: true,
        },
      ]);

      expect(getArchivedVersionSidebarItems('13.0.0', 'mermaid.js.org')).toEqual([
        { text: 'v12 Docs', link: 'https://mermaid.js.org/v12/', target: '_self' },
        { text: 'v11 Docs', link: 'https://mermaid.js.org/v11/', target: '_self' },
        { text: 'v10 Docs', link: 'https://mermaid.js.org/v10/', target: '_self' },
      ]);
    });

    it('returns no archived version links on mermaid.ai or other domains', () => {
      expect(getArchivedVersionNavItems('13.0.0', 'mermaid.ai')).toEqual([]);
      expect(getArchivedVersionSidebarItems('13.0.0', 'mermaid.ai')).toEqual([]);
    });

    it('uses local siteUrl origin when previewing root site on localhost, and canonical mermaid.js.org on subpath previews', () => {
      expect(
        getArchivedVersionNavItems('13.0.0', 'mermaid.js.org', 'http://localhost:4173/')[0]?.link
      ).toBe('http://localhost:4173/v12/');
      expect(
        getArchivedVersionNavItems(
          '13.0.0',
          'mermaid.js.org',
          'https://deploy-preview-123--mermaid.netlify.app/docs/'
        )[0]?.link
      ).toBe('https://mermaid.js.org/v12/');
    });

    it('does not cause llms.txt sidebar traversal to look for local markdown files', () => {
      const sidebar = [
        {
          text: 'Releases',
          items: [
            { text: 'v12 vs v13', link: '/v13/' },
            ...getArchivedVersionSidebarItems('13.0.0', 'mermaid.js.org'),
          ],
        },
      ];
      expect(getLlmsSections(sidebar)).toEqual([
        {
          title: 'Releases',
          links: [{ title: 'v12 vs v13', relativePath: 'v13/index.md' }],
        },
      ]);
    });
  });

  describe('legacy checkout patching', () => {
    it('patches pre-siteUrl VitePress config base and favicon paths', () => {
      const input = `export default defineConfig({\n  base: '/',\n  head: [\n    ['link', { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' }],\n  ],\n});`;
      const patched = patchLegacyVitepressConfig(input, 11);
      expect(patched).toContain("base: '/v11/'");
      expect(patched).toContain("href: '/v11/favicon.ico'");
    });

    it('patches headerDomainRules logoLink so clicking the logo stays within the archived major', () => {
      const input = `export function getHeaderLogoLink(hostname: string) {\n  return isMermaidJsOrgHostname(hostname) ? '/' : { link: 'https://mermaid.ai', target: '_self' };\n}`;
      const patched = patchLegacyHeaderDomainRules(input, 12);
      expect(patched).toContain("isMermaidJsOrgHostname(hostname) ? '/v12/' :");
    });
  });

  describe('archived build post-processing', () => {
    it('injects noindex, banner script, and prefixes legacy root-relative asset paths idempotently', () => {
      const rawHtml = [
        '<!doctype html>',
        '<html>',
        '<head><title>Flowchart | Mermaid</title></head>',
        '<body><img src="/icons/folder.svg"><img src="/user-avatars/knut.png"><img src="/v12/icons/already.svg"></body>',
        '</html>',
      ].join('');

      const once = postProcessArchivedHtml(rawHtml, { major: 12, version: '12.4.1' });
      expect(once).toContain('<meta name="robots" content="noindex">');
      expect(once).toContain(
        '<script src="/archived-version-banner.js" data-mermaid-major="12" data-mermaid-version="12.4.1" defer></script>'
      );
      expect(once).toContain('src="/v12/icons/folder.svg"');
      expect(once).toContain('src="/v12/user-avatars/knut.png"');
      expect(once).toContain('src="/v12/icons/already.svg"');

      const twice = postProcessArchivedHtml(once, { major: 12, version: '12.4.1' });
      expect(twice).toBe(once);
    });

    it('does not duplicate noindex when page already has a robots noindex tag', () => {
      const rawHtml =
        '<html><head><meta name="robots" content="noindex"></head><body>Hi</body></html>';
      const out = postProcessArchivedHtml(rawHtml, { major: 12, version: '12.4.1' });
      expect(out.match(/name="robots"/g)?.length).toBe(1);
    });

    it('rewrites legacy /icons/ and /user-avatars/ literals in JS bundles idempotently', () => {
      const rawJs = `const a="/icons/folder.svg",b='/user-avatars/alice.png',c="/v11/icons/ok.svg";`;
      const once = postProcessArchivedJs(rawJs, 11);
      expect(once).toBe(
        `const a="/v11/icons/folder.svg",b='/v11/user-avatars/alice.png',c="/v11/icons/ok.svg";`
      );
      expect(postProcessArchivedJs(once, 11)).toBe(once);
    });
  });

  describe('assembleVersionedSite', () => {
    it('merges current site with archived builds, post-processes archived files, removes nested robots.txt, and writes versions.json', () => {
      const root = makeTempDir();
      const currentDir = join(root, 'current');
      const v12Dir = join(root, 'archived-v12');
      const outDir = join(root, 'site');

      mkdirSync(join(currentDir, 'v13'), { recursive: true });
      writeFileSync(join(currentDir, 'index.html'), '<html><body>v13 home</body></html>');
      writeFileSync(join(currentDir, 'robots.txt'), 'User-agent: *\nAllow: /\n');
      writeFileSync(join(currentDir, 'v13', 'index.html'), '<html><body>v12 vs v13</body></html>');

      mkdirSync(join(v12Dir, 'assets'), { recursive: true });
      mkdirSync(join(v12Dir, 'syntax'), { recursive: true });
      writeFileSync(
        join(v12Dir, 'index.html'),
        '<html><head><title>Mermaid</title></head><body>v12 home</body></html>'
      );
      writeFileSync(
        join(v12Dir, 'syntax', 'flowchart.html'),
        '<html><head></head><body><img src="/icons/folder.svg"></body></html>'
      );
      writeFileSync(join(v12Dir, 'assets', 'app.js'), 'const x = "/user-avatars/dev.png";');
      writeFileSync(join(v12Dir, 'robots.txt'), 'User-agent: *\n');

      const manifest = buildVersionsManifest('13.0.0', [
        {
          major: 12,
          version: '12.4.1',
          tag: 'mermaid@12.4.1',
          path: '/v12/',
          url: 'https://mermaid.js.org/v12/',
        },
      ]);

      assembleVersionedSite({
        currentDir,
        outDir,
        manifest,
        archivedDirs: new Map([[12, v12Dir]]),
      });

      expect(readFileSync(join(outDir, 'index.html'), 'utf8')).toContain('v13 home');
      expect(readFileSync(join(outDir, 'v13', 'index.html'), 'utf8')).toContain('v12 vs v13');
      expect(existsSync(join(outDir, 'v12', 'robots.txt'))).toBe(false);

      const v12Flowchart = readFileSync(join(outDir, 'v12', 'syntax', 'flowchart.html'), 'utf8');
      expect(v12Flowchart).toContain('content="noindex"');
      expect(v12Flowchart).toContain('/archived-version-banner.js');
      expect(v12Flowchart).toContain('src="/v12/icons/folder.svg"');

      const v12Js = readFileSync(join(outDir, 'v12', 'assets', 'app.js'), 'utf8');
      expect(v12Js).toContain('"/v12/user-avatars/dev.png"');

      const writtenManifest = JSON.parse(readFileSync(join(outDir, 'versions.json'), 'utf8'));
      expect(writtenManifest).toEqual(manifest);
    });

    it('throws if an archived major directory collides with an existing directory in current docs (such as /v13/)', () => {
      const root = makeTempDir();
      const currentDir = join(root, 'current');
      const collidingDir = join(root, 'archived-v13');
      const outDir = join(root, 'site');

      mkdirSync(join(currentDir, 'v13'), { recursive: true });
      writeFileSync(join(currentDir, 'index.html'), '<html></html>');
      writeFileSync(join(currentDir, 'v13', 'index.html'), '<html>showcase</html>');

      mkdirSync(collidingDir, { recursive: true });
      writeFileSync(join(collidingDir, 'index.html'), '<html>archive</html>');

      const manifest = buildVersionsManifest('14.0.0', [
        {
          major: 13,
          version: '13.0.0',
          tag: 'mermaid@13.0.0',
          path: '/v13/',
          url: 'https://mermaid.js.org/v13/',
        },
      ]);

      expect(() =>
        assembleVersionedSite({
          currentDir,
          outDir,
          manifest,
          archivedDirs: new Map([[13, collidingDir]]),
        })
      ).toThrow(/collides with existing path/);
    });
  });
});
