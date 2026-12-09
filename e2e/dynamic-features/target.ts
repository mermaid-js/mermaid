/**
 * What this suite tests (`../under-test.ts`): the repository's source by default, or the
 * packages installed in the folder named by `MERMAID_UNDER_TEST`.
 */
import { installedVersions, reportDir, targetLabel } from '../under-test.ts';

/** The packages the v13 page loads: v12 has callbacks, HTML labels, icons and math built in, v13 in plugins. */
export const PACKAGES = [
  'mermaid',
  '@mermaid-js/plugin-interactions',
  '@mermaid-js/plugin-html-labels',
  '@mermaid-js/plugin-icons',
  '@mermaid-js/plugin-math',
] as const;

export const VERSIONS = installedVersions(PACKAGES);

/** One line naming what was tested, for the report. */
export const TARGET_LABEL = targetLabel(VERSIONS);

/** The report folder: `report/` for the source, `report-<mermaid version>/` for installed packages. */
export const REPORT = reportDir(import.meta.dirname, VERSIONS);

/** The page server's port: one per target, so a running server is never reused for the other. */
export const PORT = Number(process.env.MERMAID_DYNAMIC_FEATURES_PORT ?? (VERSIONS ? 9331 : 9330));
