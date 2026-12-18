import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MERMAID_JS_ORG_ORIGIN,
  patchLegacyHeaderDomainRules,
  patchLegacyVitepressConfig,
} from '../versionedDocsCore.mjs';

function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--major' && argv[i + 1]) {
      out.major = argv[i + 1];
      i += 1;
    } else if (arg === '--cwd' && argv[i + 1]) {
      out.cwd = argv[i + 1];
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      out.out = argv[i + 1];
      i += 1;
    } else if (arg === '--site-origin' && argv[i + 1]) {
      out.siteOrigin = argv[i + 1];
      i += 1;
    } else if (arg === '--skip-install') {
      out.skipInstall = true;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const major = Number(args.major);
if (!Number.isInteger(major) || major <= 0) {
  throw new Error(`--major <number> is required, got "${String(args.major)}"`);
}
if (typeof args.out !== 'string' || !args.out) {
  throw new Error('--out <dir> is required');
}

const checkoutDir = resolve(typeof args.cwd === 'string' ? args.cwd : process.cwd());
const outDir = resolve(args.out);
const siteOrigin = (
  typeof args.siteOrigin === 'string'
    ? args.siteOrigin
    : process.env.DOCS_SITE_ORIGIN || MERMAID_JS_ORG_ORIGIN
).replace(/\/$/, '');
const siteUrl = `${siteOrigin}/v${major}/`;
const pnpmBin = process.env.PNPM_BIN || 'pnpm';

/**
 * Runs pnpm inside `checkoutDir` with inherited stdio.
 * @param {string[]} pnpmArgs
 * @param {Record<string, string | undefined>} [extraEnv]
 */
function runPnpm(pnpmArgs, extraEnv = {}) {
  execFileSync(pnpmBin, pnpmArgs, {
    cwd: checkoutDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...extraEnv,
    },
  });
}

/**
 * Applies a text transform to a file if it exists.
 * @param {string} relativeFile
 * @param {(source: string) => string} transform
 */
function patchFileIfPresent(relativeFile, transform) {
  const fullPath = resolve(checkoutDir, relativeFile);
  if (!existsSync(fullPath)) return;
  const original = readFileSync(fullPath, 'utf8');
  const updated = transform(original);
  if (updated !== original) {
    writeFileSync(fullPath, updated);
  }
}

const modernDocsPkg = resolve(checkoutDir, 'packages/docs/package.json');
const legacyDocsPkg = resolve(checkoutDir, 'packages/mermaid/src/docs/package.json');

let builtDistDir;

if (existsSync(modernDocsPkg)) {
  // Modern layout (v13+)
  patchFileIfPresent('packages/docs/.vitepress/headerDomainRules.ts', (src) =>
    patchLegacyHeaderDomainRules(src, major)
  );

  if (!args.skipInstall) {
    runPnpm(['install', '--frozen-lockfile']);
    runPnpm(['build']);
    runPnpm(['-C', 'packages/docs', 'install', '--frozen-lockfile']);
  }

  runPnpm(['-C', 'packages/docs', 'run', 'build'], {
    DOCS_SITE_URL: siteUrl,
    DOCS_HOSTNAME: 'mermaid.js.org',
    DOCS_CONTRIBUTORS_OPTIONAL: '1',
  });
  builtDistDir = resolve(checkoutDir, 'packages/docs/.vitepress/dist');
} else if (existsSync(legacyDocsPkg)) {
  // Legacy layout (v10, v11, v12)
  const hasSiteUrl = existsSync(
    resolve(checkoutDir, 'packages/mermaid/src/docs/.vitepress/siteUrl.ts')
  );
  if (!hasSiteUrl) {
    patchFileIfPresent('packages/mermaid/src/docs/.vitepress/config.ts', (src) =>
      patchLegacyVitepressConfig(src, major)
    );
  }
  patchFileIfPresent('packages/mermaid/src/docs/.vitepress/headerDomainRules.ts', (src) =>
    patchLegacyHeaderDomainRules(src, major)
  );

  if (!args.skipInstall) {
    runPnpm(['install', '--frozen-lockfile']);
  }

  runPnpm(['--filter', 'mermaid', 'run', 'docs:build:vitepress'], {
    DOCS_SITE_URL: siteUrl,
    DOCS_HOSTNAME: 'mermaid.js.org',
  });
  builtDistDir = resolve(checkoutDir, 'packages/mermaid/src/vitepress/.vitepress/dist');
} else {
  throw new Error(`Unrecognized docs directory structure in ${checkoutDir}`);
}

if (!existsSync(resolve(builtDistDir, 'index.html'))) {
  throw new Error(`Expected built index.html in ${builtDistDir}`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
cpSync(builtDistDir, outDir, { recursive: true });
