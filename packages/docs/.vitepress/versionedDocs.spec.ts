import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getLlmsSections } from './llmsTxt.js';
import {
  postProcessArchivedHtml,
  postProcessArchivedJs,
  prepareArchivedDocs,
} from './scripts/prepareArchivedDocs.js';
import {
  getArchivedFallbackPage,
  getArchivedMajors,
  getArchivedVersionNavItems,
  getArchivedVersionSidebarItems,
  parseMajorVersion,
  resolveArchivedVersions,
  resolveLatestTagForMajor,
} from './versionedDocs.js';

describe('versionedDocs', () => {
  it('parses major versions and derives descending archived majors down to v10', () => {
    expect(parseMajorVersion('13.0.0-beta.8')).toBe(13);
    expect(parseMajorVersion('13.0.0+4a84602')).toBe(13);
    expect(() => parseMajorVersion('invalid')).toThrow(/Invalid version/);
    expect(getArchivedMajors('13.0.0')).toEqual([12, 11, 10]);
    expect(getArchivedMajors('14.1.0')).toEqual([13, 12, 11, 10]);
  });

  it('resolves the highest stable release tag per major across mermaid@* and v* tags', () => {
    const tags = [
      '@mermaid-js/core@12.9.9',
      'mermaid@12.0.0',
      'mermaid@12.4.1',
      'mermaid@12.5.0-alpha.1',
      'mermaid@11.9.9',
      'mermaid@11.17.2',
      'v10.9.4',
      'v10.9.8',
      'v10.10.0-rc.1',
    ];
    expect(resolveLatestTagForMajor(tags, 12)).toEqual({
      tag: 'mermaid@12.4.1',
      version: '12.4.1',
    });
    expect(resolveLatestTagForMajor(tags, 11)).toEqual({
      tag: 'mermaid@11.17.2',
      version: '11.17.2',
    });
    expect(resolveLatestTagForMajor(tags, 10)).toEqual({ tag: 'v10.9.8', version: '10.9.8' });
    expect(resolveArchivedVersions(tags, '13.0.0').map((v) => v.path)).toEqual([
      '/v12/',
      '/v11/',
      '/v10/',
    ]);
  });

  it('emits version links and 404 fallbacks only for mermaid.js.org', () => {
    expect(getArchivedVersionNavItems('13.0.0', 'mermaid.ai')).toEqual([]);
    expect(getArchivedVersionSidebarItems('13.0.0', 'mermaid.ai')).toEqual([]);
    expect(
      getArchivedFallbackPage(
        '13.0.0',
        'mermaid.ai',
        'https://mermaid.ai/open-source/',
        'config/faq.html'
      )
    ).toBeUndefined();

    expect(
      getArchivedVersionNavItems('13.0.0', 'mermaid.js.org', 'http://localhost:4173/')[0]?.link
    ).toBe('http://localhost:4173/v12/');
    expect(
      getArchivedFallbackPage(
        '13.0.0',
        'mermaid.js.org',
        'https://mermaid.js.org/',
        '/config/faq.html'
      )
    ).toEqual({ major: 12, url: 'https://mermaid.js.org/v12/config/faq.html' });
    expect(
      getArchivedFallbackPage(
        '13.0.0',
        'mermaid.js.org',
        'https://mermaid.js.org/',
        'v12/missing.html'
      )
    ).toBeUndefined();
  });

  it('keeps archived sidebar links out of llms.txt local file lookup', () => {
    const sections = getLlmsSections([
      {
        text: 'Releases',
        items: [
          { text: 'v12 vs v13', link: '/v13/' },
          ...getArchivedVersionSidebarItems('13.0.0', 'mermaid.js.org'),
        ],
      },
    ]);
    expect(sections[0]?.links).toEqual([{ title: 'v12 vs v13', relativePath: 'v13/index.md' }]);
  });

  it('post-processes archived HTML/JS idempotently and removes nested sitemap and robots.txt', () => {
    const dist = mkdtempSync(join(tmpdir(), 'mermaid-archived-'));
    try {
      mkdirSync(join(dist, 'assets'), { recursive: true });
      writeFileSync(join(dist, 'favicon.ico'), '');
      writeFileSync(join(dist, 'sitemap.xml'), '<urlset/>');
      writeFileSync(join(dist, 'robots.txt'), 'User-agent: *');
      writeFileSync(
        join(dist, 'index.html'),
        '<html><head><link rel="canonical" href="https://mermaid.js.org/"><link href="/favicon.ico"></head><body><a class="title" href="/">M</a><img src="/icons/a.svg"></body></html>'
      );
      writeFileSync(
        join(dist, 'assets', 'app.js'),
        'const u="/user-avatars/a.png",cfg={logoLink:"/"};'
      );

      expect(prepareArchivedDocs(dist, 12, '12.4.1')).toBe(1);
      expect(existsSync(join(dist, 'sitemap.xml'))).toBe(false);
      expect(existsSync(join(dist, 'robots.txt'))).toBe(false);

      const html = readFileSync(join(dist, 'index.html'), 'utf8');
      expect(html).not.toContain('rel="canonical"');
      expect(html).toContain('content="noindex"');
      expect(html).toContain('href="/v12/favicon.ico"');
      expect(html).toContain('<a class="title" href="/v12/">');
      expect(html).toContain('src="/v12/icons/a.svg"');
      expect(html).toContain('/archived-version-banner.js');
      expect(postProcessArchivedHtml(html, { major: 12, version: '12.4.1' })).toBe(html);

      const js = readFileSync(join(dist, 'assets', 'app.js'), 'utf8');
      expect(js).toBe('const u="/v12/user-avatars/a.png",cfg={logoLink:"/v12/"};');
      expect(postProcessArchivedJs(js, 12)).toBe(js);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
