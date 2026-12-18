import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildVersionsManifest,
  POST_PROCESS_VERSION,
  resolveArchivedVersions,
} from '../versionedDocsCore.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../../..');

function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--write-github-output') {
      out.writeGithubOutput = true;
    } else if (arg === '--manifest-out' && argv[i + 1]) {
      out.manifestOut = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const mermaidPkg = JSON.parse(
  readFileSync(resolve(repoRoot, 'packages/mermaid/package.json'), 'utf8')
);
const currentVersion = mermaidPkg.version;

const rawTags = execFileSync('git', ['tag', '-l'], {
  cwd: repoRoot,
  encoding: 'utf8',
  maxBuffer: 16 * 1024 * 1024,
})
  .split('\n')
  .filter(Boolean);

let archived = resolveArchivedVersions(rawTags, currentVersion);

if (process.env.DOCS_ARCHIVED_MAJORS) {
  const allowed = new Set(
    process.env.DOCS_ARCHIVED_MAJORS.split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0)
  );
  archived = archived.filter((item) => allowed.has(item.major));
}

const include = archived.map((item) => {
  const sha = execFileSync('git', ['rev-parse', `${item.tag}^{commit}`], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).trim();
  return {
    ...item,
    sha,
    cacheKey: `docs-archived-v${item.major}-${sha}-pp${POST_PROCESS_VERSION}`,
  };
});

const manifest = buildVersionsManifest(currentVersion, archived);

if (typeof args.manifestOut === 'string') {
  writeFileSync(resolve(args.manifestOut), `${JSON.stringify(manifest, null, 2)}\n`);
}

if (args.writeGithubOutput && process.env.GITHUB_OUTPUT) {
  const lines = [
    `matrix=${JSON.stringify({ include })}`,
    `manifest=${JSON.stringify(manifest)}`,
    `has_archived=${include.length > 0 ? 'true' : 'false'}`,
  ];
  appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
} else {
  process.stdout.write(`${JSON.stringify({ manifest, matrix: { include } }, null, 2)}\n`);
}
