/**
 * The JSON diagram with the hand-drawn look (D842, #1536), through `createMermaid().render()`
 * over every JSON fixture: each box outline (`node`), header band (`part`), header rule and row
 * separator (`divider`), port dot and colour swatch (`mark`) and edge (`edge`) draws through `w.outline`, so it is
 * sketched under `handDrawn` in every theme family (D307). The text and the bounds are as before.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { handDrawn } from './index.ts';

const DIR = fileURLToPath(new URL('../../../e2e/diagrams/json/', import.meta.url));
const FIXTURES = readdirSync(DIR, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.mmd'))
  .sort()
  .map((f) => [f, readFileSync(join(DIR, f), 'utf8')] as const)
  // The hand-drawn baselines set the look themselves; corpus.spec.ts renders them.
  .filter(([, s]) => !s.includes('look: handDrawn'));
const FAMILIES: Config['theme'][] = ['classic', 'redux', 'neo', 'neo-dark', 'default'];

type Config = Parameters<ReturnType<typeof createMermaid>['initialize']>[0];

async function render(source: string, theme?: Config['theme'], look?: Config['look']) {
  const m = createMermaid();
  m.initialize({ deterministic: true, theme, look });
  await m.registerExternalDiagrams([handDrawn]);
  return m.render('j', source);
}

const all = (s: string, re: RegExp): string[] => s.match(re) ?? [];
/** The tag of each element with class `cls`. */
const tags = (svg: string, cls: string): string[] =>
  [...svg.matchAll(new RegExp(`<(\\w+) class="${cls}"`, 'g'))].map(([, t]) => t!);
const SHAPES = ['json-box-outline', 'json-header-bkg', 'json-header-rule', 'json-row-separator'];
// The fixture of #1526 repeats a key on purpose (D843), so that warning is expected.
const warned = (w: readonly { code: string }[]) => w.filter((x) => x.code !== 'JSON_DUPLICATE_KEY');

describe('JSON hand-drawn (D842)', () => {
  it('has fixtures with edges and ports to sketch', () => {
    expect(FIXTURES.some(([, s]) => s.includes('{', s.indexOf('{') + 1))).toBe(true);
  });

  describe.each(FAMILIES)('%s', (theme) => {
    it.each(FIXTURES)('sketches every shape of %s', async (_, source) => {
      const plain = await render(source, theme);
      const r = await render(source, theme, 'handDrawn');
      expect(warned(r.warnings)).toEqual([]);
      for (const cls of [...SHAPES, 'json-port', 'json-swatch']) {
        const before = tags(plain.svg, cls);
        expect(tags(r.svg, cls)).toEqual(before.map(() => 'g'));
      }
      expect(r.svg).not.toMatch(/<(?:rect|circle) /);
      // An edge stays one `path.json-edge`, its line redrawn.
      const edge = /<path class="json-edge"[^>]*>/g;
      const ids = (s: string) => all(s, edge).map((p) => p.replace(/ d="[^"]*"/, ''));
      expect(ids(r.svg)).toEqual(ids(plain.svg));
      if (ids(plain.svg).length > 0) expect(all(r.svg, edge)).not.toEqual(all(plain.svg, edge));
      // The text is written as before; the bounds come from the layout.
      const text = /<text[^>]*>[\s\S]*?<\/text>/g;
      expect(all(r.svg, text)).toEqual(all(plain.svg, text));
      expect(/viewBox="[^"]*"/.exec(r.svg)![0]).toBe(/viewBox="[^"]*"/.exec(plain.svg)![0]);
    });
  });

  it('draws the plain look as it does without the plugin', async () => {
    for (const [, source] of FIXTURES) {
      const m = createMermaid();
      m.initialize({ deterministic: true });
      const bare = await m.render('j', source);
      expect((await render(source)).svg).toBe(bare.svg);
    }
  });
});

describe('YAML hand-drawn parity (D868, #1627)', () => {
  const ROOT = new URL('../../../', import.meta.url);
  const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8');
  const PAIRS = [
    [
      'flat-object',
      'packages/conformance/src/yaml/fixtures/flat-object.yaml.mmd',
      'e2e/diagrams/json/pr-check/flat-object.mmd',
    ],
    [
      'nested',
      'packages/conformance/src/yaml/fixtures/nested.yaml.mmd',
      'packages/conformance/src/yaml/fixtures/nested.json.mmd',
    ],
  ] as const;

  describe.each(FAMILIES)('%s', (theme) => {
    it.each(PAIRS)('%s renders identical hand-drawn SVG as JSON', async (_, yamlPath, jsonPath) => {
      const yamlOut = await render(read(yamlPath), theme, 'handDrawn');
      const jsonOut = await render(read(jsonPath), theme, 'handDrawn');
      expect(warned(yamlOut.warnings)).toEqual([]);
      expect(yamlOut.svg).toBe(jsonOut.svg);
    });
  });

  it('sketches YAML alias dashed edges and cycles while preserving stroke-dasharray (#1632)', async () => {
    const src = ['yaml', 'node: &self', '  label: head', '  next: *self', 'other: *self', ''].join(
      '\n'
    );
    const plain = await render(src, 'classic');
    const sketched = await render(src, 'classic', 'handDrawn');
    expect(warned(sketched.warnings)).toEqual([]);
    expect(sketched.svg).not.toMatch(/<(?:rect|circle) /);
    const aliasEdge = /<path class="json-edge json-alias"[^>]*>/g;
    const plainAliases = all(plain.svg, aliasEdge);
    const drawnAliases = all(sketched.svg, aliasEdge);
    expect(plainAliases).toHaveLength(2);
    expect(drawnAliases).toHaveLength(2);
    expect(drawnAliases.map((p) => p.replace(/ d="[^"]*"/, ''))).toEqual(
      plainAliases.map((p) => p.replace(/ d="[^"]*"/, ''))
    );
    expect(drawnAliases).not.toEqual(plainAliases);
    expect(drawnAliases[0]).toContain('stroke-dasharray=');
    const textRe = /<text[^>]*>[\s\S]*?<\/text>/g;
    expect(all(sketched.svg, textRe)).toEqual(all(plain.svg, textRe));
    expect(/viewBox="[^"]*"/.exec(sketched.svg)![0]).toBe(/viewBox="[^"]*"/.exec(plain.svg)![0]);
  });
});
