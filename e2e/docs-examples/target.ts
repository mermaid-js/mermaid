/**
 * What this suite tests (`../under-test.ts`): the repository's source by default, or the
 * published packages installed in the folder named by `MERMAID_UNDER_TEST`.
 */
import { installedVersions, INSTALLED_DIR, reportDir, targetLabel } from '../under-test.ts';

export { INSTALLED_DIR };

/** The packages the page loads: mermaid and what the docs site registers for these pages. */
export const PACKAGES = [
  'mermaid',
  '@mermaid-js/plugin-hand-drawn',
  '@mermaid-js/plugin-html-labels',
  '@mermaid-js/plugin-icons',
  '@mermaid-js/plugin-interactions',
  '@mermaid-js/plugin-math',
  '@mermaid-js/layout-elk',
] as const;

/**
 * Layout packages the docs site registers that a target may not have (`layout-grid` is newer
 * than some branches). The page imports each from its stand-in, `optional-layouts/<name>.ts`,
 * an empty list, and `server.ts` swaps the stand-in for the package's source entry or the
 * installed package when the target has one.
 */
export const OPTIONAL_LAYOUTS: Readonly<Record<string, { source: string; pkg: string }>> = {
  'layout-grid': { source: 'packages/layout-grid/src/index.ts', pkg: '@mermaid-js/layout-grid' },
};

export const VERSIONS = installedVersions(PACKAGES);

/** One line naming what was tested, for the report. */
export const TARGET_LABEL = targetLabel(VERSIONS);

/** The report folder: `report/` for the source, `report-<mermaid version>/` for installed packages. */
export const REPORT = reportDir(import.meta.dirname, VERSIONS);

/** The page server's port: a different one per target, so a running server is never reused for the other. */
export const PORT = Number(process.env.MERMAID_DOCS_PORT ?? (VERSIONS ? 9321 : 9320));
