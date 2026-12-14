import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export const SYSTEM_FONT_DIR = '/System/Library/Fonts/Supplemental';

export const METRICS_PATH = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'core',
  'src',
  'text',
  'metrics.ts'
);

/**
 * Arimo's static regular and bold TrueType files, from the pinned dev dependency
 * `@expo-google-fonts/arimo` (OFL-1.1), so the sans table is the same on every platform (D895).
 */
const ARIMO_DIR = dirname(
  createRequire(import.meta.url).resolve('@expo-google-fonts/arimo/package.json')
);

/** A family's font files: in `dir` when given, else in the font folder the CLI is given. */
export interface FontFiles {
  readonly family: string;
  readonly regular: string;
  readonly bold: string;
  readonly dir?: string;
}

/**
 * The built-in tables: the sans table read from Arimo (D895, measured also for Arial, Liberation
 * Sans and Helvetica), then Courier New, the face the monospace names map to (D644). The table
 * measurer falls back to `arimo`.
 */
export const FONT_FILES: readonly FontFiles[] = [
  {
    family: 'arimo',
    regular: join('400Regular', 'Arimo_400Regular.ttf'),
    bold: join('700Bold', 'Arimo_700Bold.ttf'),
    dir: ARIMO_DIR,
  },
  { family: 'courier new', regular: 'Courier New.ttf', bold: 'Courier New Bold.ttf' },
];

/** The paths of a family's regular and bold files, with `fontDir` for those the tool does not own. */
export function fontPaths(files: FontFiles, fontDir: string): { regular: string; bold: string } {
  const dir = files.dir ?? fontDir;
  return { regular: join(dir, files.regular), bold: join(dir, files.bold) };
}

/**
 * The opt-in tables (D895): not in core, shipped by `mermaid` as `mermaid/fonts/<file>.json` for
 * `fontTables` (D645). No open font has their advances, so they are read from the font folder
 * into {@link OPT_IN_METRICS_PATH}, which `pnpm gen:fonts` turns into the JSON files.
 */
export const OPT_IN_FONT_FILES: readonly (FontFiles & { readonly file: string })[] = [
  {
    family: 'trebuchet ms',
    file: 'trebuchet-ms',
    regular: 'Trebuchet MS.ttf',
    bold: 'Trebuchet MS Bold.ttf',
  },
  { family: 'verdana', file: 'verdana', regular: 'Verdana.ttf', bold: 'Verdana Bold.ttf' },
];

/** The opt-in tables' rows, written by the CLI from the font files, as `metrics.ts` is. */
export const OPT_IN_METRICS_PATH = join(import.meta.dirname, 'opt-in-metrics.ts');

/**
 * Opt-in tables made by hand with `mermaid font-table` from a font the repository does not hold
 * (D895), each with its provenance in the README beside it. `pnpm gen:fonts` copies them as they
 * are to {@link FONT_TABLES_DIR}, with the generated ones.
 */
export const HAND_MADE_FONT_TABLES_DIR = join(import.meta.dirname, '..', 'fonts');

/** Where `pnpm gen:fonts` writes the opt-in tables; `mermaid`'s build copies them to `dist/fonts`. */
export const FONT_TABLES_DIR = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  'packages',
  'mermaid',
  'src',
  'generated',
  'fonts'
);
