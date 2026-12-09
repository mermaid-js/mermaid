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
 * The built-in tables: Trebuchet MS and Verdana, the sans table read from Arimo (D895, measured
 * also for Arial, Liberation Sans and Helvetica), then Courier New, the face the monospace names
 * map to (D644). The table measurer falls back to `arimo`.
 */
export const FONT_FILES: readonly FontFiles[] = [
  { family: 'trebuchet ms', regular: 'Trebuchet MS.ttf', bold: 'Trebuchet MS Bold.ttf' },
  { family: 'verdana', regular: 'Verdana.ttf', bold: 'Verdana Bold.ttf' },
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
