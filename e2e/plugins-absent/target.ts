/**
 * What this suite tests (`../under-test.ts`): the repository's source by default, or the
 * published packages installed in the folder named by `MERMAID_UNDER_TEST`.
 */
import { installedVersions, INSTALLED_DIR, reportDir, targetLabel } from '../under-test.ts';

export { INSTALLED_DIR };

/** The packages the suite loads, as the page and the bundled app import them. */
export const PACKAGES = [
  'mermaid',
  '@mermaid-js/plugin-hand-drawn',
  '@mermaid-js/plugin-html-labels',
  '@mermaid-js/plugin-icons',
  '@mermaid-js/plugin-math',
  '@mermaid-js/layout-elk',
] as const;

export const VERSIONS = installedVersions(PACKAGES);

/** One line naming what was tested, for the report. */
export const TARGET_LABEL = targetLabel(VERSIONS);

/** The report folder: `report/` for the source, `report-<mermaid version>/` for installed packages. */
export const REPORT = reportDir(import.meta.dirname, VERSIONS);

/** The page server's port: a different one per target, so a running server is never reused for the other. */
export const PORT = Number(process.env.MERMAID_PLUGINS_PORT ?? (VERSIONS ? 9311 : 9310));
