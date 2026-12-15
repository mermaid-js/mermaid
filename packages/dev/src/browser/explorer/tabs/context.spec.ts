/**
 * The tab contract (`context.ts`): tabs act only through `ctx`, so no tab imports the file
 * API (`../api.ts`) or another tab.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canvasOf, type RenderOutcome, type RenderSettings } from './context.ts';

const TABS = import.meta.dirname;
const tabFiles = readdirSync(TABS).filter(
  (name) => name.endsWith('.ts') && !name.includes('.spec.')
);

const imports = (file: string): string[] =>
  [...readFileSync(join(TABS, file), 'utf8').matchAll(/^\s*import[^'"]*['"]([^'"]+)['"]/gm)].map(
    (m) => m[1]!
  );

describe('the tab contract', () => {
  it.each(tabFiles)('%s does not import the file API', (file) => {
    expect(imports(file)).not.toContain('../api.ts');
  });
});

describe('canvasOf', () => {
  const settings: RenderSettings = {};
  const rendered = (svg: string): RenderOutcome => ({
    ok: true,
    result: { svg, diagramType: 'flowchart-v2', width: 1, height: 1, warnings: [] },
    warnings: [],
    ms: 1,
  });

  it('is empty and light without a context', () => {
    expect(canvasOf(undefined)).toEqual({ svg: '', dark: false });
  });

  it('shows the latest SVG, and nothing after a failed render', () => {
    expect(canvasOf({ outcome: rendered('<svg/>'), settings, text: 'flowchart' }).svg).toBe(
      '<svg/>'
    );
    const failed: RenderOutcome = { ok: false, error: new Error('x'), ms: 1 };
    expect(canvasOf({ outcome: failed, settings, text: 'flowchart' }).svg).toBe('');
  });

  it('is dark for a dark theme', () => {
    const ctx = { outcome: undefined, text: 'flowchart' };
    expect(canvasOf({ ...ctx, settings: { theme: 'dark' } }).dark).toBe(true);
    expect(canvasOf({ ...ctx, settings: { theme: 'default' } }).dark).toBe(false);
  });
});
