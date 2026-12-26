import { statSync } from 'node:fs';
import { posix, resolve } from 'node:path';

const REPO_URL = 'https://github.com/mermaid-js/mermaid';
const REPO_BRANCH = 'develop';
/** The docs source folder, from the repository root. */
const DOCS_DIR = 'packages/docs';

const repoTargetKind = (repoRoot: string, repoPath: string): 'tree' | 'blob' | undefined => {
  try {
    return statSync(resolve(repoRoot, repoPath)).isDirectory() ? 'tree' : 'blob';
  } catch {
    return undefined;
  }
};

/**
 * The contributor guides link to source files with paths relative to the Markdown file, so the
 * links work when a guide is read on GitHub. On the built site those files do not exist. This
 * returns the GitHub URL for a link to an existing file or folder outside the docs folder, and
 * `undefined` for any other link (another docs page, an anchor, an absolute or external URL, or
 * a missing repository target so VitePress's dead-link check catches it).
 */
export function repoLinkToGitHub(
  href: string,
  relativePath: string,
  repoRoot: string
): string | undefined {
  if (!href.startsWith('.')) return undefined;
  const [, path = '', suffix = ''] = /^([^#?]*)(.*)$/.exec(href) ?? [];
  const fromRepoRoot = posix.normalize(
    posix.join(DOCS_DIR, posix.dirname(relativePath), path)
  );
  if (fromRepoRoot.startsWith('..')) return undefined;
  if (fromRepoRoot === DOCS_DIR || fromRepoRoot.startsWith(`${DOCS_DIR}/`)) return undefined;
  const repoPath = fromRepoRoot === '.' ? '' : fromRepoRoot.replace(/\/$/, '');
  const kind = repoTargetKind(repoRoot, repoPath);
  if (!kind) return undefined;
  return `${REPO_URL}/${kind}/${REPO_BRANCH}/${repoPath}${suffix}`;
}
