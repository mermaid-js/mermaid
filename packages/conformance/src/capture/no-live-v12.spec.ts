import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../', import.meta.url));
/** This spec, which names what it looks for. */
const THIS = join('capture', 'no-live-v12.spec.ts');

/**
 * What starts a live mermaid\@12: the oracle loaders, the lexer oracles' own check, and an import
 * of v12's packages that is not a type import.
 */
const STARTS_V12 = [
  /\bloadOracle\s*\(/,
  /\bload(?:Jison|Langium)LexerOracle\s*\(/,
  /\bcheckLexerOracles\s*\(/,
  /\bimport\s*\(\s*['"]mermaid-(?:parser-)?v12['"]/,
  /^import\s+(?!type\b)[^;]*from\s+['"]mermaid-(?:parser-)?v12['"]/m,
];

/** The spec files under `dir`, relative to `src`. */
function specFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return specFiles(path);
    return e.name.endsWith('.spec.ts') ? [relative(SRC, path)] : [];
  });
}

/**
 * D863, decision 1 of the #1044 review: the specs read v12's results from the capture in every
 * mode. A run that needs a live v12 (an outside folder, another fuzz seed) is a command in
 * `src/cli/`, which #1619 removes with v12.
 */
describe('the conformance specs', () => {
  it('start no live mermaid@12, in any mode', () => {
    const live = specFiles(SRC).filter((file) => {
      if (file === THIS) return false;
      const text = readFileSync(join(SRC, file), 'utf8');
      return STARTS_V12.some((pattern) => pattern.test(text));
    });
    expect(live).toEqual([]);
  });

  it('finds what starts one', () => {
    const starts = (text: string) => STARTS_V12.some((pattern) => pattern.test(text));
    expect(starts('const oracle = await loadOracle();')).toBe(true);
    expect(starts("const m = await import('mermaid-v12');")).toBe(true);
    expect(starts("import mermaid from 'mermaid-v12';")).toBe(true);
    expect(starts("import type * as v12 from 'mermaid-v12';")).toBe(false);
    expect(starts("import { loadCapture } from '../capture/reader.ts';")).toBe(false);
  });
});
