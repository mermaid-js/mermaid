import type { Browser } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DriveOptions, Site } from './driver.ts';
import { OPEN_TIMEOUT_MS, driveBrowser } from './driver.ts';

const pending = () => new Promise<never>(() => {});

/** A browser whose pages load, and whose harness answers with `evaluate`. */
function fakeBrowser(page: { goto?: () => Promise<void>; evaluate?: () => Promise<unknown> }) {
  const close = vi.fn(() => Promise.resolve());
  const done = () => Promise.resolve();
  const newPage = () =>
    Promise.resolve({
      on: () => {},
      goto: done,
      reload: done,
      waitForFunction: done,
      evaluate: pending,
      ...page,
    });
  const browser = { newContext: () => Promise.resolve({ newPage, close }) };
  return { browser: browser as unknown as Browser, close };
}

const drive = (browser: Browser) =>
  driveBrowser({
    browser,
    server: { origin: 'http://localhost' } as DriveOptions['server'],
    site: { base: { version: '13.0.0 (abc1234)' } } as Site,
    renderers: ['v13-base'],
    fixtures: [],
    reps: 1,
    budgetMs: 1,
    timeoutMs: 1,
    liftLimits: true,
    strip: true,
    log: () => {},
  });

afterEach(() => vi.useRealTimers());

describe('driveBrowser with a v13-base that does not open', () => {
  it('gives up on a page that never becomes ready, and closes it', async () => {
    vi.useFakeTimers();
    const { browser, close } = fakeBrowser({});
    const runs = drive(browser);
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
    expect((await runs)[0]).toMatchObject({
      status: 'init-error',
      error: `v13-base did not open within ${OPEN_TIMEOUT_MS} ms`,
      version: '13.0.0 (abc1234)',
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it('closes a page that fails to load', async () => {
    const { browser, close } = fakeBrowser({
      goto: () => Promise.reject(new Error('goto failed')),
    });
    expect((await drive(browser))[0]).toMatchObject({ status: 'init-error', error: 'goto failed' });
    expect(close).toHaveBeenCalledOnce();
  });
});
