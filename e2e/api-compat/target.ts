/**
 * What this suite tests (`../under-test.ts`): the repository's source by default, or the
 * `mermaid` package installed in the folder named by `MERMAID_UNDER_TEST`.
 */
import { installedVersions, reportDir, targetLabel } from '../under-test.ts';

export const VERSIONS = installedVersions(['mermaid']);

/** One line naming what was tested, for the report. */
export const TARGET_LABEL = targetLabel(VERSIONS);

/** The report folder: `report/` for the source, `report-<mermaid version>/` for an installed package. */
export const REPORT = reportDir(import.meta.dirname, VERSIONS);

/** The page server's port: one per target, so a running server is never reused for the other. */
export const PORT = Number(process.env.MERMAID_API_COMPAT_PORT ?? (VERSIONS ? 9321 : 9320));
