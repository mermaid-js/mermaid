import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const RE_OPTION_DECL = /export\s+(?:interface|type)\s+(\w+(?:Parse|Limit)Options)\b/g;
const RE_MANUAL_LIMIT = /(?:^|[{;,])\s*(?:readonly\s+)?(maxNodes|maxEdges|maxDepth)\s*\?:/gm;

function stripComments(source: string): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      const nl = source.indexOf('\n', i + 2);
      i = nl === -1 ? source.length : nl;
    } else if (ch === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      i = close === -1 ? source.length : close + 2;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function findBodyStart(source: string, from: number): number {
  let angle = 0;
  for (let i = from; i < source.length; i++) {
    const ch = source[i];
    if (ch === '<') angle++;
    else if (ch === '>') angle--;
    else if (angle === 0 && ch === '{') return i;
    else if (angle === 0 && ch === ';') return -1;
  }
  return -1;
}

function extractBody(source: string, from: number): string {
  const open = findBodyStart(source, from);
  if (open === -1) return '';
  let depth = 1;
  for (let i = open + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return '';
}

function topLevelBody(body: string): string {
  let out = '';
  let depth = 0;
  for (const ch of body) {
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
    } else if (depth === 0) {
      out += ch;
    }
  }
  return out;
}

function findManualLimits(source: string, prefix: string): string[] {
  const code = stripComments(source);
  const found: string[] = [];
  RE_OPTION_DECL.lastIndex = 0;
  for (let match = RE_OPTION_DECL.exec(code); match !== null; match = RE_OPTION_DECL.exec(code)) {
    const name = match[1] ?? '';
    const body = topLevelBody(extractBody(code, match.index + match[0].length));
    if (!body) continue;
    RE_MANUAL_LIMIT.lastIndex = 0;
    for (let prop = RE_MANUAL_LIMIT.exec(body); prop !== null; prop = RE_MANUAL_LIMIT.exec(body)) {
      found.push(`${prefix}:${name}.${prop[1]}`);
    }
  }
  return found;
}

function parserFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...parserFiles(full));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('diagram parser cap options (core Limits)', () => {
  it('types maxNodes, maxEdges and maxDepth from @mermaid-js/core/limits', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const scannedPackages: string[] = [];
    const violations: string[] = [];

    for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    )) {
      if (!entry.isDirectory() || !entry.name.startsWith('diagram-')) continue;
      const parserDir = join(root, entry.name, 'src', 'parser');
      if (!existsSync(parserDir)) continue;
      scannedPackages.push(entry.name);
      for (const file of parserFiles(parserDir).sort()) {
        const rel = relative(join(root, entry.name), file).replaceAll('\\', '/');
        const source = readFileSync(file, 'utf8');
        violations.push(...findManualLimits(source, `${entry.name}/${rel}`));
      }
    }

    expect(scannedPackages.length).toBeGreaterThanOrEqual(30);
    expect(scannedPackages).toContain('diagram-flowchart');
    expect(violations).toEqual([]);
  });
});
