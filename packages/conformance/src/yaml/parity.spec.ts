import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../index.ts';

// YAML-as-JSON parity (#1627, D868): identical data authored as YAML and JSON renders to identical
// SVG and ASCII text, and honours themes and the shared `json` config section identically.

interface ParityPair {
  readonly name: string;
  readonly yamlPath: string;
  readonly jsonPath: string;
}

const CONFORMANCE_FIXTURES = 'packages/conformance/src/yaml/fixtures';

const PAIRS: readonly ParityPair[] = [
  {
    name: 'pr-check/flat-object',
    yamlPath: 'e2e/diagrams/yaml/pr-check/flat-object.mmd',
    jsonPath: 'e2e/diagrams/json/pr-check/flat-object.mmd',
  },
  {
    name: 'pr-check/services',
    yamlPath: 'e2e/diagrams/yaml/pr-check/services.mmd',
    jsonPath: `${CONFORMANCE_FIXTURES}/services.json.mmd`,
  },
  {
    name: 'nested',
    yamlPath: `${CONFORMANCE_FIXTURES}/nested.yaml.mmd`,
    jsonPath: `${CONFORMANCE_FIXTURES}/nested.json.mmd`,
  },
  {
    name: 'top-sequence',
    yamlPath: `${CONFORMANCE_FIXTURES}/top-sequence.yaml.mmd`,
    jsonPath: `${CONFORMANCE_FIXTURES}/top-sequence.json.mmd`,
  },
  {
    name: 'top-scalar (yaml-beta)',
    yamlPath: `${CONFORMANCE_FIXTURES}/top-scalar.yaml.mmd`,
    jsonPath: `${CONFORMANCE_FIXTURES}/top-scalar.json.mmd`,
  },
  {
    name: 'dark-theme',
    yamlPath: `${CONFORMANCE_FIXTURES}/dark-theme.yaml.mmd`,
    jsonPath: 'e2e/diagrams/json/baseline/dark-theme.mmd',
  },
  {
    name: 'pr-check/person-tb',
    yamlPath: 'e2e/diagrams/yaml/pr-check/person-tb.mmd',
    jsonPath: 'e2e/diagrams/json/pr-check/person-tb.mmd',
  },
  {
    name: 'direction-tb',
    yamlPath: `${CONFORMANCE_FIXTURES}/direction-tb.yaml.mmd`,
    jsonPath: 'e2e/diagrams/json/baseline/direction-tb.mmd',
  },
  {
    name: 'direction-rl',
    yamlPath: `${CONFORMANCE_FIXTURES}/direction-rl.yaml.mmd`,
    jsonPath: 'e2e/diagrams/json/baseline/direction-rl.mmd',
  },
  {
    name: 'direction-bt',
    yamlPath: `${CONFORMANCE_FIXTURES}/direction-bt.yaml.mmd`,
    jsonPath: 'e2e/diagrams/json/baseline/direction-bt.mmd',
  },
  {
    name: 'statements',
    yamlPath: `${CONFORMANCE_FIXTURES}/statements.yaml.mmd`,
    jsonPath: `${CONFORMANCE_FIXTURES}/statements.json.mmd`,
  },
];

function loadPair(pair: ParityPair): { yaml: string; json: string } {
  return {
    yaml: readFileSync(join(REPO_ROOT, pair.yamlPath), 'utf8'),
    json: readFileSync(join(REPO_ROOT, pair.jsonPath), 'utf8'),
  };
}

type InitConfig = Parameters<ReturnType<typeof createMermaid>['initialize']>[0];

async function renderPairSvg(pair: ParityPair, config?: InitConfig) {
  const { yaml, json } = loadPair(pair);
  const m = createMermaid();
  m.initialize({ deterministic: true, ...config });
  const yamlOut = await m.render('diagram', yaml);
  const jsonOut = await m.render('diagram', json);
  return { yamlOut, jsonOut };
}

describe('YAML diagram parity against JSON (#1627, #1628, D868)', () => {
  it.each(PAIRS)('$name produces identical SVG as JSON', async (pair) => {
    const { yamlOut, jsonOut } = await renderPairSvg(pair);
    expect(yamlOut.diagramType).toBe('yaml');
    expect(jsonOut.diagramType).toBe('json');
    expect(yamlOut.warnings).toEqual([]);
    expect(jsonOut.warnings).toEqual([]);
    expect(yamlOut.svg).toBe(jsonOut.svg);
  });

  const themes = ['default', 'dark', 'neo', 'redux-dark-color'] as const;
  it.each(themes)('matches JSON under theme %s', async (theme) => {
    const { yamlOut, jsonOut } = await renderPairSvg(PAIRS[2]!, { theme });
    expect(yamlOut.warnings).toEqual([]);
    expect(yamlOut.svg).toBe(jsonOut.svg);
  });

  it('honours shared json config section identically (collapseDepth, maxValueWidth, useMaxWidth)', async () => {
    const { yamlOut, jsonOut } = await renderPairSvg(PAIRS[2]!, {
      json: { collapseDepth: 1, maxValueWidth: 80, useMaxWidth: false },
    });
    expect(yamlOut.warnings).toEqual([]);
    expect(yamlOut.svg).toBe(jsonOut.svg);
  });

  const asciiPairs = [PAIRS[0]!, PAIRS[1]!, PAIRS[2]!, PAIRS[3]!, ...PAIRS.slice(6)];
  const asciiCases = asciiPairs.flatMap((pair) =>
    (['unicode', 'ascii'] as const).map((charset) => ({ pair, charset }))
  );

  it.each(asciiCases)(
    '$pair.name produces identical ASCII output in $charset charset',
    async ({ pair, charset }) => {
      const { yaml, json } = loadPair(pair);
      const m = createMermaid();
      m.initialize({ deterministic: true });
      const opts = { format: 'ascii' as const, config: { ascii: { charset } } };
      const yamlOut = await m.render('diagram', yaml, opts);
      const jsonOut = await m.render('diagram', json, opts);
      expect(yamlOut.warnings).toEqual(jsonOut.warnings);
      expect(yamlOut.text).toBe(jsonOut.text);
    }
  );

  it('matches JSON for folded block scalars, decimal numbers as written, swatches and maxValueWidth (#1629)', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true, json: { maxValueWidth: 140 } });
    const yamlSrc = [
      'yaml',
      'folded: >-',
      '  the quick brown fox',
      '  jumps over the lazy dog',
      'clipped: >',
      '  line one',
      '  line two',
      'num: 1.0',
      'sci: 1e3',
      'swatch: "#3b82f6"',
      'nil: ~',
      'empty:',
      '',
    ].join('\n');
    const jsonSrc = [
      'json',
      '{',
      '  "folded": "the quick brown fox jumps over the lazy dog",',
      '  "clipped": "line one line two\\n",',
      '  "num": 1.0,',
      '  "sci": 1e3,',
      '  "swatch": "#3b82f6",',
      '  "nil": null,',
      '  "empty": null',
      '}',
      '',
    ].join('\n');
    const yamlOut = await m.render('parity-scalars', yamlSrc);
    const jsonOut = await m.render('parity-scalars', jsonSrc);
    expect(yamlOut.warnings).toEqual([]);
    expect(yamlOut.svg).toBe(jsonOut.svg);
  });

  it('matches JSON for duplicate keys (warnings, source order, @n AST ids, and SVG/ASCII parity, #1630)', async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    const yamlSrc = ['yaml', 'a: 1', 'b: { k: 10, k: 20 }', 'a:', '  x: 2', 'a: 3', ''].join('\n');
    const jsonSrc = [
      'json',
      '{',
      '  "a": 1,',
      '  "b": { "k": 10, "k": 20 },',
      '  "a": { "x": 2 },',
      '  "a": 3',
      '}',
      '',
    ].join('\n');
    const yamlOut = await m.render('parity-duplicates', yamlSrc);
    const jsonOut = await m.render('parity-duplicates', jsonSrc);
    expect(yamlOut.warnings.map((w) => [w.code, w.message])).toEqual(
      jsonOut.warnings.map((w) => [w.code, w.message])
    );
    expect(yamlOut.warnings.map((w) => w.code)).toEqual([
      'JSON_DUPLICATE_KEY',
      'JSON_DUPLICATE_KEY',
      'JSON_DUPLICATE_KEY',
    ]);
    expect(yamlOut.svg).toBe(jsonOut.svg);

    const yamlAscii = await m.render('parity-duplicates', yamlSrc, { format: 'ascii' });
    const jsonAscii = await m.render('parity-duplicates', jsonSrc, { format: 'ascii' });
    expect(yamlAscii.text).toBe(jsonAscii.text);
  });
});
