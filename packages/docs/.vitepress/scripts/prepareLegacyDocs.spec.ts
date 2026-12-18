import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addLegacyBanner,
  prepareLegacyDocs,
  rebaseAssetFolders,
  rebaseLogoLink,
  rebaseRootLinks,
} from './prepareLegacyDocs.js';

const page =
  '<html><head><title>Flowchart</title><link rel="canonical" href="https://mermaid.js.org/syntax/flowchart.html"></head><body class="x"><div id="app"></div></body></html>';

describe('addLegacyBanner', () => {
  const html = addLegacyBanner(page, 12);

  it('keeps the page out of search engines', () => {
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toContain('rel="canonical"');
  });

  it('puts the banner before the app, linking to the latest docs outside the router', () => {
    expect(html).toContain(
      '<body class="x"><div id="legacy-docs-banner" role="note">You are reading the documentation for Mermaid v12. <a href="/" target="_self">'
    );
    expect(html.indexOf('legacy-docs-banner"')).toBeLessThan(html.indexOf('id="app"'));
  });

  it('makes room for the banner above the VitePress nav', () => {
    expect(html).toContain('--vp-layout-top-height: 40px');
  });

  it('does not add a second robots tag or banner', () => {
    const noindexed = page.replace('</head>', '<meta name="robots" content="noindex"></head>');
    expect(addLegacyBanner(noindexed, 12).match(/name="robots"/g)).toHaveLength(1);
    expect(addLegacyBanner(html, 12)).toBe(html);
  });
});

describe('rebaseRootLinks', () => {
  const has = (path: string) => ['favicon.ico', 'user-avatars/knsv.png'].includes(path);

  it('points root paths the build has at its own copy', () => {
    expect(
      rebaseRootLinks(
        '<link rel="icon" href="/favicon.ico"><img src="/user-avatars/knsv.png?v=1">',
        '/v10/',
        has
      )
    ).toBe('<link rel="icon" href="/v10/favicon.ico"><img src="/v10/user-avatars/knsv.png?v=1">');
  });

  it('leaves prefixed, missing, protocol-relative and bare root paths alone', () => {
    const html =
      '<a href="/v10/intro/"></a><img src="/user-avatars/other.png"><script src="//cdn.example/x.js"></script><a href="/"></a>';
    expect(rebaseRootLinks(html, '/v10/', has)).toBe(html);
  });
});

describe('rebaseAssetFolders', () => {
  it('points quoted paths into asset folders at the older build, leaving page links alone', () => {
    const js =
      'avatar:`/user-avatars/${e}.png`,{iconUrl:"/icons/folder.svg"},{link:"/community/intro"}';
    expect(rebaseAssetFolders(js, '/v11/', ['user-avatars', 'icons'])).toBe(
      'avatar:`/v11/user-avatars/${e}.png`,{iconUrl:"/v11/icons/folder.svg"},{link:"/community/intro"}'
    );
  });

  it('does not prefix a path twice', () => {
    const js = '"/v11/icons/a.svg"';
    expect(rebaseAssetFolders(js, '/v11/', ['icons'])).toBe(js);
  });
});

describe('rebaseLogoLink', () => {
  it('points the header logo at the older version in the page and in the site data', () => {
    const html =
      '<a class="title" href="/" data-v-1><img src="/v12/favicon.svg"></a>' +
      '<script>window.__VP_SITE_DATA__=JSON.parse("{\\"themeConfig\\":{\\"logoLink\\":\\"/\\"}}")</script>';
    expect(rebaseLogoLink(html, '/v12/')).toBe(
      '<a class="title" href="/v12/" data-v-1><img src="/v12/favicon.svg"></a>' +
        '<script>window.__VP_SITE_DATA__=JSON.parse("{\\"themeConfig\\":{\\"logoLink\\":\\"/v12/\\"}}")</script>'
    );
  });

  it('leaves a logo that already links inside the older version alone', () => {
    const html = '<a class="title" href="/v10/"></a>';
    expect(rebaseLogoLink(html, '/v10/')).toBe(html);
  });
});

describe('prepareLegacyDocs', () => {
  it('rewrites every page and script, and removes the sitemap and robots.txt', () => {
    const dist = mkdtempSync(join(tmpdir(), 'legacy-docs-'));
    mkdirSync(join(dist, 'syntax'));
    writeFileSync(join(dist, 'index.html'), page.replace('</head>', '<link href="/favicon.ico"></head>'));
    writeFileSync(join(dist, 'favicon.ico'), '');
    writeFileSync(join(dist, 'syntax', 'flowchart.html'), page);
    writeFileSync(join(dist, 'sitemap.xml'), '<urlset/>');
    writeFileSync(join(dist, 'robots.txt'), 'User-agent: *');
    mkdirSync(join(dist, 'user-avatars'));
    mkdirSync(join(dist, 'assets'));
    writeFileSync(join(dist, 'assets', 'theme.js'), 'a=`/user-avatars/${e}.png`;b="/syntax/x"');

    expect(prepareLegacyDocs(dist, 12)).toBe(2);
    expect(readFileSync(join(dist, 'syntax', 'flowchart.html'), 'utf8')).toContain(
      'legacy-docs-banner'
    );
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toContain('href="/v12/favicon.ico"');
    expect(readFileSync(join(dist, 'assets', 'theme.js'), 'utf8')).toBe(
      'a=`/v12/user-avatars/${e}.png`;b="/syntax/x"'
    );
    expect(existsSync(join(dist, 'sitemap.xml'))).toBe(false);
    expect(existsSync(join(dist, 'robots.txt'))).toBe(false);
  });
});
