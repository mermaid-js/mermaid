/**
 * The v12 side of every comparison in this suite: conformance's `mermaid-v12` dependency, read by
 * path (the repository root does not list it), and the report's `meta.json`, which names it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPORT, TARGET_LABEL } from './target.ts';

const V12_DIR = join(import.meta.dirname, '../../packages/conformance/node_modules/mermaid-v12');

/** The IIFE bundle a v12 page loads, served for `/v12/mermaid.min.js` by each spec. */
export const V12_BUNDLE = join(V12_DIR, 'dist', 'mermaid.min.js');

export const V12_VERSION = (
  JSON.parse(readFileSync(join(V12_DIR, 'package.json'), 'utf8')) as { version: string }
).version;

/** Writes `meta.json`: what was compared with what, for `build-report.ts`. */
export function writeMeta(): void {
  mkdirSync(REPORT, { recursive: true });
  writeFileSync(
    join(REPORT, 'meta.json'),
    JSON.stringify({ v12: V12_VERSION, target: TARGET_LABEL }, null, 2)
  );
}
