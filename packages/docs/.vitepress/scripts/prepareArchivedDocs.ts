/**
 * Resolves archived major release tags and post-processes built archived VitePress outputs
 * for `/v<major>/` on mermaid.js.org. Uses only Node built-ins and erasable TypeScript so
 * `node` can execute it directly without installing dependencies.
 */
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildVersionsManifest, resolveArchivedVersions } from '../versionedDocs.ts';

export function rebaseRootLinks(
  html: string,
  base: string,
  hasFile: (path: string) => boolean
): string {
  return html
    .replace(/<a class="title" href="\/">/g, `<a class="title" href="${base}">`)
    .replace(/(\s(?:src|href))="\/(?!\/)([^"#?]+)([^"]*)"/g, (match, attr, path, rest) =>
      !`/${path}`.startsWith(base) && hasFile(path) ? `${attr}="${base}${path}${rest}"` : match
    );
}

export function postProcessArchivedHtml(
  html: string,
  info: { major: number; version: string },
  hasFile: (path: string) => boolean = () => false
): string {
  const base = `/v${info.major}/`;
  let out = rebaseRootLinks(html, base, hasFile)
    .replace(/(["'])\/(icons|user-avatars)\//g, (_m, q, dir) => `${q}${base}${dir}/`)
    .replace(/<link rel="canonical"[^>]*>/gi, '');

  if (!/<meta\s[^>]*name=["']robots["'][^>]*>/i.test(out) && out.includes('</head>')) {
    out = out.replace('</head>', '<meta name="robots" content="noindex"></head>');
  }

  const marker = '/archived-version-banner.js';
  if (!out.includes(marker) && out.includes('</body>')) {
    const tag = `<script src="${marker}" data-mermaid-major="${info.major}" data-mermaid-version="${info.version}" defer></script>`;
    out = out.replace('</body>', `${tag}</body>`);
  }
  return out;
}

export function postProcessArchivedJs(js: string, major: number): string {
  const base = `/v${major}/`;
  return js
    .replace(/(["'])\/(icons|user-avatars)\//g, (_m, q, dir) => `${q}${base}${dir}/`)
    .replace(/logoLink:(["'])\/\1/g, (_m, q) => `logoLink:${q}${base}${q}`);
}

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walkFiles(full) : [full];
  });
}

export function prepareArchivedDocs(dist: string, major: number, version: string): number {
  for (const file of ['sitemap.xml', 'robots.txt']) {
    rmSync(join(dist, file), { force: true });
  }
  const hasFile = (path: string) => existsSync(join(dist, path));
  let htmlCount = 0;
  for (const file of walkFiles(dist)) {
    if (file.endsWith('.html')) {
      const src = readFileSync(file, 'utf8');
      writeFileSync(file, postProcessArchivedHtml(src, { major, version }, hasFile));
      htmlCount += 1;
    } else if (file.endsWith('.js')) {
      const src = readFileSync(file, 'utf8');
      const next = postProcessArchivedJs(src, major);
      if (next !== src) writeFileSync(file, next);
    }
  }
  return htmlCount;
}

function resolveFromGit() {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
  const pkg = JSON.parse(
    readFileSync(resolve(repoRoot, 'packages/mermaid/package.json'), 'utf8')
  ) as { version: string };
  const tags = execFileSync('git', ['tag', '-l'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
    .split('\n')
    .filter(Boolean);

  const archived = resolveArchivedVersions(tags, pkg.version);
  const include = archived.map((item) => ({
    ...item,
    isModernLayout: existsSync(resolve(repoRoot, 'packages/docs')) && item.major >= 13,
  }));
  const manifest = buildVersionsManifest(pkg.version, archived);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      [
        `matrix=${JSON.stringify({ include })}`,
        `manifest=${JSON.stringify(manifest)}`,
        `has_archived=${include.length > 0 ? 'true' : 'false'}`,
      ].join('\n') + '\n'
    );
  } else {
    process.stdout.write(`${JSON.stringify({ manifest, matrix: { include } }, null, 2)}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, dist, majorArg, version = ''] = process.argv.slice(2);
  if (cmd === '--resolve') {
    resolveFromGit();
  } else if (cmd === 'prepare' && dist && Number.isInteger(Number(majorArg))) {
    const count = prepareArchivedDocs(resolve(dist), Number(majorArg), version);
    process.stdout.write(`Prepared ${count} archived v${majorArg} HTML pages in ${dist}\n`);
  } else {
    throw new Error('Usage: prepareArchivedDocs.ts --resolve | prepare <dist> <major> [version]');
  }
}
