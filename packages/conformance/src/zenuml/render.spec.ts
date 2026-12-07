import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveConfig } from '@mermaid-js/core/config';
import { pxProfile } from '@mermaid-js/core/layout';
import { assertInert } from '@mermaid-js/core/svg';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { layoutZenuml, parseZenuml, zenuml } from '@mermaid-js/diagram-zenuml';
import { zenumlLayoutViolations } from '@mermaid-js/diagram-zenuml/testing';
import { REPO_ROOT } from '../index.ts';
import { deterministicApi } from '../render-api.ts';
import { wellFormed } from '../svg-props.ts';

const ZENUML_DIR = join(REPO_ROOT, 'e2e/diagrams/zenuml');

function collectMmd(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return collectMmd(full);
      return entry.name.endsWith('.mmd') ? [full] : [];
    })
    .sort();
}

const FIXTURES = collectMmd(ZENUML_DIR).map(
  (file) =>
    [file.slice(ZENUML_DIR.length + 1).replaceAll('\\', '/'), readFileSync(file, 'utf8')] as const
);

describe('zenuml corpus conformance', () => {
  it('finds the e2e zenuml fixtures', () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(4);
  });

  it.each(FIXTURES)(
    '%s parses, satisfies layout invariants, and renders inert deterministic SVG',
    async (_name, source) => {
      const parsed = parseZenuml(source);
      expect(parsed.diagnostics).toEqual([]);

      const config = resolveConfig({ zenuml: zenuml.configDefaults });
      const spec = await loadTheme('default');
      const theme = createTheme(spec, { diagram: zenuml.theme });
      const layout = layoutZenuml(parsed.model, {
        config,
        measurer: tableMeasurer,
        theme,
        units: pxProfile,
        warn: () => undefined,
      });
      expect(zenumlLayoutViolations(parsed.model, layout, config)).toEqual([]);

      const api = deterministicApi();
      const first = await api.render('zenuml-conformance', source, { now: 0 });
      const second = await api.render('zenuml-conformance', source, { now: 0 });
      expect(first.diagramType).toBe('zenuml');
      expect(first.svg).toBe(second.svg);
      expect(wellFormed(first.svg)).toBeUndefined();
      expect(() => assertInert(first.svg)).not.toThrow();
    }
  );
});
