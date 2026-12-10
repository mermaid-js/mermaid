/* eslint-disable @typescript-eslint/no-explicit-any -- the v12 harness helpers pass untyped options through */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { Buffer } from 'buffer';
import { checkWithApplitools } from './applitools.ts';
import { buildCaptureMetadata, writeArgosMetadataSidecar } from './argos-metadata.ts';

// v13: the page is packages/dev/www/e2e.html (served by `pnpm --filter @mermaid-js/dev
// serve`); it renders through packages/dev/src/adapter.ts. Integrator config is a plain
// object until the public config types land (#15).
type MermaidConfig = Record<string, any> & {
  securityLevel?: string;
  /** `output.cssVariables` (page option). */
  cssVariables?: boolean;
  /** `canvas` measures with the browser canvas; default is the deterministic table. */
  measurer?: 'canvas' | 'table';
};

interface E2EConfig {
  listUrl?: boolean;
  listId?: string;
  name?: string;
  screenshot?: boolean;
  /**
   * Relative path (without extension) for the captured screenshot, mirroring how
   * the source is stored — e.g. the mmd runner passes `diagrams/<type>/<name>`
   * so the composite sheets group by diagram folder instead of the runner spec file.
   * When unset, the screenshot is written under the spec's own folder.
   */
  screenshotPath?: string;
  /** Fail when mermaid renders its syntax-error diagram instead of the requested type. Default true. */
  rejectErrorDiagram?: boolean;
}
type E2EMermaidConfig = MermaidConfig & E2EConfig;

interface CodeObject {
  code: string | string[];
  mermaid: E2EMermaidConfig;
}

export const utf8ToB64 = (str: string): string => {
  return Buffer.from(decodeURIComponent(encodeURIComponent(str))).toString('base64');
};

/** Keep screenshot names within filesystem limits (ENAMETOOLONG on long test titles). */
const shortenScreenshotName = (name: string, maxLen = 180): string => {
  const sanitized = name.replace(/\s+/g, '-');
  if (sanitized.length <= maxLen) {
    return sanitized;
  }
  const hash = createHash('sha1').update(sanitized).digest('hex').slice(0, 8);
  return `${sanitized.slice(0, maxLen - 9)}-${hash}`;
};

export const mermaidUrl = (
  graphStr: string | string[],
  options: E2EMermaidConfig,
  api: boolean
): string => {
  const codeObject: CodeObject = {
    code: graphStr,
    mermaid: options,
  };
  const objStr: string = JSON.stringify(codeObject);
  let url = `/e2e.html?graph=${utf8ToB64(objStr)}`;
  if (api && typeof graphStr === 'string') {
    url = `/xss.html?graph=${graphStr}`;
  }

  if (options.listUrl) {
    console.log(options.listId, ' ', url);
  }

  return url;
};

export const imgSnapshotTest = async (
  page: Page,
  testInfo: TestInfo,
  graphStr: string,
  _options: E2EMermaidConfig = {},
  api = false,
  validation?: any
): Promise<void> => {
  // v13 keeps the theme's own fonts (v12 forced courier): the baseline shows what users get.
  const options: E2EMermaidConfig = { ..._options };

  const url: string = mermaidUrl(graphStr, options, api);
  await openURLAndVerifyRendering(page, testInfo, url, options, validation);
};

export const urlSnapshotTest = async (
  page: Page,
  testInfo: TestInfo,
  url: string,
  options: E2EMermaidConfig = {},
  _api = false,
  validation?: any
): Promise<void> => {
  await openURLAndVerifyRendering(page, testInfo, url, options, validation);
};

export const renderGraph = async (
  page: Page,
  testInfo: TestInfo,
  graphStr: string | string[],
  options: E2EMermaidConfig = {},
  api = false
): Promise<void> => {
  const url: string = mermaidUrl(graphStr, options, api);
  await openURLAndVerifyRendering(page, testInfo, url, options);
};

/** Root mermaid diagram SVG — excludes nested icon/asset SVGs (e.g. architecture services). */
export const diagramSvg = (page: Page): Locator => page.locator('svg[aria-roledescription]');

/** Assert the page shows a real diagram, not mermaid's syntax-error fallback SVG. */
export const assertDiagramNotError = async (page: Page): Promise<void> => {
  const svg = diagramSvg(page).first();
  await expect(svg).not.toHaveAttribute('aria-roledescription', 'error');
  await expect(svg.locator('.error-icon')).toHaveCount(0);
};

export const openURLAndVerifyRendering = async (
  page: Page,
  testInfo: TestInfo,
  url: string,
  { screenshot = true, rejectErrorDiagram = true, ...options }: E2EMermaidConfig,
  validation?: any
): Promise<void> => {
  const name: string = shortenScreenshotName(options.name ?? testInfo.titlePath.join(' '));

  // Capture browser-side errors so a render failure reports the real cause
  // instead of a bare "svg not visible" timeout.
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`[pageerror] ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[console.error] ${msg.text()}`);
    }
  });

  await page.goto(url);

  // Prefer the explicit rendered flag from viewer.js; fall back to SVG visibility.
  try {
    await page.waitForFunction(() => (window as any).rendered === true, undefined, {
      timeout: 5_000,
    });
  } catch {
    try {
      await diagramSvg(page).first().waitFor({ state: 'visible', timeout: 15_000 });
    } catch (error) {
      const details = [...pageErrors, ...consoleErrors];
      if (details.length > 0) {
        throw new Error(
          `Diagram did not render (window.rendered never set, no SVG). Browser errors:\n${details.join('\n')}`
        );
      }
      throw error;
    }
  }

  const renderError = await page.evaluate(() => (window as any).renderError as string | undefined);
  if (renderError && rejectErrorDiagram) {
    throw new Error(`Diagram did not render: ${renderError}`);
  }

  // xssAttack() throws after injecting #the-malware and still leaves an SVG, so a
  // catch-only check misses it. Do not fail on every pageerror: error-diagram
  // tests and "render after error" cases throw mermaid parse errors on purpose.
  const xssErrors = pageErrors.filter((msg) => msg.includes('XSS Succeeded'));
  if (xssErrors.length > 0) {
    throw new Error(`XSS payload executed during render:\n${xssErrors.join('\n')}`);
  }

  if (options.securityLevel === 'sandbox') {
    const iframe = page.locator('iframe');
    await expect(iframe).toBeVisible();
    if (validation) {
      await validation(iframe);
    }
  } else {
    const svg = diagramSvg(page).first();
    await expect(svg).toBeVisible();
    await expect(svg).not.toHaveAttribute('viewbox'); // cspell:ignore viewbox

    if (rejectErrorDiagram) {
      await assertDiagramNotError(page);
    }

    if (validation) {
      await validation(svg);
    }
  }

  if (screenshot) {
    await verifyScreenshot(page, testInfo, name, options.screenshotPath, url);
  }
};

export const verifyScreenshot = async (
  page: Page,
  testInfo: TestInfo,
  name: string,
  screenshotPath?: string,
  pageUrl?: string
): Promise<void> => {
  const useArgos = process.env.RUN_VISUAL_TEST === 'true';

  // Capture only the rendered diagram SVG so each screenshot is a tight crop of
  // the diagram rather than the whole viewport (mostly empty space). Fall back
  // to the full page when there is no top-level diagram SVG — e.g. sandboxed
  // diagrams (the SVG lives in an iframe) and the iife/xss/external-diagram tests.
  const svg = diagramSvg(page).first();
  const hasSvg = (await svg.count()) > 0;
  const target = hasSvg ? svg : page;

  // An animated edge is an SVG `<animate>` (D606), which runs on the SVG's own clock:
  // Playwright's `animations: 'disabled'` stops CSS animations only. Hold every diagram at 0 so
  // the dashes are in the same place in each capture.
  // Wait for any web fonts (Arimo and its unicode-range subsets, D895) to settle before capture.
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const root of document.querySelectorAll('svg')) {
      root.pauseAnimations();
      root.setCurrentTime(0);
    }
  });
  const specRelPath = relative(testInfo.project.testDir, testInfo.file).split(sep).join('/');

  // The manual Applitools run (e2e-applitools.yml), for when Argos is unavailable (D886).
  if (process.env.USE_APPLI) {
    await checkWithApplitools(page, hasSvg, name, specRelPath, screenshotPath);
    return;
  }

  if (useArgos) {
    // Capture a native PNG; a dedicated CI job composites these into sheets
    // (grouped by folder) and uploads them once.
    const screenshotDir = process.env.SCREENSHOT_DIR ?? 'e2e/screenshots';
    const sanitizeSegment = (segment: string) =>
      segment.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
    let outPath: string;
    if (screenshotPath) {
      // Mirror the source's storage path (e.g. diagrams/<type>/<name>) so the
      // sheets group by that folder rather than the runner spec file.
      const safeSubpath = screenshotPath.split('/').map(sanitizeSegment).join('/');
      outPath = join(screenshotDir, `${safeSubpath}.png`);
    } else {
      // `name` carries the spec path + test title and may contain characters
      // GitHub artifacts reject (" : < > | * ?) or path separators; flatten it to
      // a safe slug. The spec folder lives in specRelPath, which the batch job
      // groups by, so the filename only needs to be unique within the spec.
      outPath = join(screenshotDir, specRelPath, `${sanitizeSegment(name)}.png`);
    }
    mkdirSync(dirname(outPath), { recursive: true });
    const buffer = await target.screenshot({ animations: 'disabled', scale: 'device' });
    writeFileSync(outPath, buffer);
    await writeArgosMetadataSidecar(
      outPath,
      buildCaptureMetadata({
        testInfo,
        screenshotPath,
        url: pageUrl ?? page.url(),
      })
    );
  } else {
    const snapshotName = `${name}.png`;
    const snapshotPath = testInfo.snapshotPath(snapshotName, { kind: 'screenshot' });

    if (!existsSync(snapshotPath)) {
      mkdirSync(dirname(snapshotPath), { recursive: true });
      const screenshot = await target.screenshot({ animations: 'disabled', scale: 'device' });
      writeFileSync(snapshotPath, screenshot);
      return;
    }

    await expect(target).toHaveScreenshot(snapshotName, {
      animations: 'disabled',
      scale: 'device',
    });
  }
};

/**
 * Asserts that no element ID appears more than once in the current document.
 */
export const assertNoDuplicateIds = async (page: Page): Promise<void> => {
  const duplicates = await page.evaluate(() => {
    const allElements = document.querySelectorAll('[id]');
    const idCounts: Record<string, number> = {};
    for (const el of allElements) {
      const id = el.getAttribute('id')!;
      idCounts[id] = (idCounts[id] || 0) + 1;
    }
    return Object.entries(idCounts).filter(([, count]) => count > 1);
  });

  expect(
    duplicates,
    `Duplicate IDs found: ${duplicates.map(([id, n]) => `${id} (${n}x)`).join(', ')}`
  ).toHaveLength(0);
};

export const verifyNumber = (value: number, expected: number, deltaPercent = 10): void => {
  const low = expected * (1 - deltaPercent / 100);
  const high = expected * (1 + deltaPercent / 100);
  expect(value).toBeGreaterThanOrEqual(low);
  expect(value).toBeLessThanOrEqual(high);
};
