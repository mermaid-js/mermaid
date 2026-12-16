/**
 * The examples of the docs' syntax pages: every fenced `mermaid` and `mermaid-example` block,
 * as the docs site renders it. Each keeps its page, line and the heading above it, for the
 * report, and whether it sets config (front matter `config:` or a `%%{init: …}%%` directive),
 * with its source without that config so the spec can check that the config has an effect.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { selectedPages } from './pages.ts';

const REPO = join(import.meta.dirname, '..', '..');

/**
 * Where the pages are read from: `DOCS_REF`, a git ref, `origin/develop` by default because the
 * docs site is built from `develop`; or `worktree` for the files in this checkout. A branch's
 * copy of the docs may be older than the site's.
 */
export const DOCS_REF = process.env.DOCS_REF?.trim() || 'origin/develop';

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** One line naming where the pages came from, for the report: the ref and its commit. */
export function docsSourceLabel(ref: string = DOCS_REF): string {
  if (ref === 'worktree') return 'docs from this checkout';
  return `docs from ${ref}@${git('rev-parse', '--short', ref).trim()}`;
}

/** The markdown of `page` at `ref`. */
export function readPage(page: string, ref: string = DOCS_REF): string {
  const path = `packages/docs/syntax/${page}.md`;
  if (ref === 'worktree') return readFileSync(join(REPO, path), 'utf8');
  try {
    return git('show', `${ref}:${path}`);
  } catch {
    throw new Error(
      `${path} is not at ${ref}. Fetch it (git fetch origin develop) or set DOCS_REF.`
    );
  }
}

export interface Example {
  /** `<page>-<n>`, numbered from 1 in page order: the test's and the files' name. */
  readonly id: string;
  readonly page: string;
  /** The 1-based line of the opening fence in the page. */
  readonly line: number;
  /** The nearest heading above the block. */
  readonly heading: string;
  readonly fence: 'mermaid' | 'mermaid-example';
  readonly source: string;
  /** The same source without its config, or undefined when it sets none. */
  readonly withoutConfig: string | undefined;
}

const OPEN = /^(\s*)(`{3,}|~{3,})(mermaid|mermaid-example)\s*$/;
const HEADING = /^#{1,6}\s+(.*?)\s*#*\s*$/;

/** Every example on `page`, in page order. */
export function examplesOf(page: string, markdown: string): Example[] {
  const lines = markdown.split('\n');
  const examples: Example[] = [];
  let heading = page;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const head = HEADING.exec(line);
    if (head) {
      heading = head[1]!;
      continue;
    }
    const open = OPEN.exec(line);
    if (!open) continue;
    const [, indent = '', marker = '', fence = ''] = open;
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j]!;
      if (
        l.trim().startsWith(marker[0]!.repeat(marker.length)) &&
        l.trim().replace(/[`~]/g, '') === ''
      )
        break;
      body.push(l.startsWith(indent) ? l.slice(indent.length) : l.trimStart());
    }
    const source = body.join('\n');
    examples.push({
      id: `${page}-${examples.length + 1}`,
      page,
      line: i + 1,
      heading,
      fence: fence as Example['fence'],
      source,
      withoutConfig: stripConfig(source),
    });
    i = j;
  }
  return examples;
}

/**
 * `source` without its config: the front matter's `config:` key and everything indented under
 * it, and every `%%{init: …}%%` directive. Undefined when the source sets no config. Front
 * matter left with nothing in it is removed.
 */
export function stripConfig(source: string): string | undefined {
  let changed = false;
  let out = source;
  const front = /^(\s*---\s*\n)([\s\S]*?\n)(---\s*(?:\n|$))/.exec(out);
  if (front) {
    const kept: string[] = [];
    let inConfig = false;
    for (const l of front[2]!.split('\n')) {
      if (/^config\s*:/.test(l)) {
        inConfig = true;
        changed = true;
        continue;
      }
      if (inConfig && (/^\s/.test(l) || l === '')) continue;
      inConfig = false;
      kept.push(l);
    }
    const rest = out.slice(front[0].length);
    const body = kept.join('\n').trim();
    out = body ? `${front[1]}${body}\n${front[3]}${rest}` : rest;
  }
  const directives = /%%\{\s*init\s*:[\s\S]*?\}%%\s*\n?/g;
  if (directives.test(out)) {
    changed = true;
    out = out.replace(directives, '');
  }
  return changed ? out : undefined;
}

/** The examples of the pages of this run (`pages.ts`), read from `DOCS_REF`. */
export function loadExamples(pages: readonly string[] = selectedPages()): Example[] {
  return pages.flatMap((page) => examplesOf(page, readPage(page)));
}
