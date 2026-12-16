import type { Page } from '@playwright/test';

export interface ApplitoolsBatch {
  id: string;
  name: string;
}

/** One batch per diagram folder (mmd fixtures) or spec file, like the Argos sheets. */
export const applitoolsBatch = (
  runId: string,
  specRelPath: string,
  screenshotPath?: string
): ApplitoolsBatch => {
  const segments = screenshotPath?.split('/') ?? [];
  const name = segments.length > 1 ? segments.slice(0, -1).join('/') : specRelPath;
  return { id: `mermaid-batch-${runId}-${name}`, name };
};

/**
 * Test name: the fixture's path under `diagrams/` (Applitools keys a baseline by app and test
 * name, not by batch, and base names repeat across folders, D886), or the title path without the
 * spec-file prefix.
 */
export const applitoolsTestName = (
  name: string,
  specRelPath: string,
  screenshotPath?: string
): string => {
  const segments = screenshotPath?.split('/') ?? [];
  if (segments.length > 1) {
    return segments[0] === 'diagrams' ? segments.slice(1).join('/') : segments.join('/');
  }
  const specPrefix = `${specRelPath.replace(/\s+/g, '-')}-`;
  return name.startsWith(specPrefix) ? name.slice(specPrefix.length) : name;
};

/** The part of `@applitools/eyes-playwright` this harness calls. */
interface EyesSdk {
  ClassicRunner: new () => unknown;
  Eyes: new (runner: unknown) => {
    setConfiguration(config: { appName: string; batch: ApplitoolsBatch }): void;
    open(page: Page, appName: string, testName: string): Promise<unknown>;
    check(name: string, target: unknown): Promise<unknown>;
    close(throwErr: boolean): Promise<unknown>;
  };
  Target: { region(selector: string): unknown; window(): { fully(): unknown } };
}

/**
 * The SDK is not a dependency of this repository: its licence is not open source, and only the
 * manual Applitools workflow uses it (`.github/workflows/e2e-applitools.yml` installs it for its
 * run, D886). Loaded by a computed name, so neither TypeScript nor knip looks for it.
 */
const EYES_SDK = '@applitools/eyes-playwright';

/**
 * Sends one check to Applitools (`USE_APPLI`): the diagram SVG when there is one, else the full
 * window. One batch per diagram folder or spec file, a run-wide id from `APPLITOOLS_BATCH_ID`
 * (seeded in playwright.config.ts). The SDK reads the key and branches from `APPLITOOLS_*`.
 */
export const checkWithApplitools = async (
  page: Page,
  hasSvg: boolean,
  name: string,
  specRelPath: string,
  screenshotPath?: string
): Promise<void> => {
  const runId = process.env.APPLITOOLS_BATCH_ID;
  if (!runId)
    throw new Error(
      'APPLITOOLS_BATCH_ID is unset; playwright.config.ts should seed it for USE_APPLI runs'
    );
  const { Eyes, ClassicRunner, Target } = (await import(EYES_SDK)) as EyesSdk;
  const eyes = new Eyes(new ClassicRunner());
  eyes.setConfiguration({
    appName: 'Mermaid',
    batch: applitoolsBatch(runId, specRelPath, screenshotPath),
  });
  await eyes.open(page, 'Mermaid', applitoolsTestName(name, specRelPath, screenshotPath));
  await eyes.check(
    'Click!',
    hasSvg ? Target.region('svg[aria-roledescription]') : Target.window().fully()
  );
  await eyes.close(true);
};
