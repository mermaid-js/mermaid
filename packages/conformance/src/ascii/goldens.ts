/**
 * The mermaid-ascii goldens' inputs (`packages/conformance/ascii/<group>/<name>/input.mmd`) as
 * capture items (D863, #1612): `ascii-fixtures.spec.ts` and `er-goldens.spec.ts` compare v12's
 * verdict on each, read from the flowchart and ER captures (`<type>/verdict-capture.ts`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CorpusItem } from '../types.ts';

/** The goldens' folder. */
export const ASCII_ROOT = fileURLToPath(new URL('../../ascii/', import.meta.url));

/** The flowchart goldens' groups (`ascii-fixtures.spec.ts`). */
export const FLOWCHART_GOLDEN_GROUPS = ['ascii', 'extended-chars', 'multibyte'] as const;

/** The upstream ER goldens' groups (`er-goldens.spec.ts`); `er-v13/` is v13's own. */
export const ER_GOLDEN_GROUPS = ['er', 'er-ascii'] as const;

/** The golden `<group>/<name>` with input `input`, as a capture item: id `ascii/<group>/<name>`. */
export const goldenItem = (fixture: string, input: string): CorpusItem => ({
  id: `ascii/${fixture}`,
  source: input,
});

/** Every golden of `groups`, as capture items. */
export const goldenItems = (groups: readonly string[]): CorpusItem[] =>
  groups.flatMap((group) =>
    readdirSync(join(ASCII_ROOT, group)).map((name) =>
      goldenItem(
        `${group}/${name}`,
        readFileSync(join(ASCII_ROOT, group, name, 'input.mmd'), 'utf8')
      )
    )
  );
