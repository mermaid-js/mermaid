/**
 * Guardrail for D945 (#9344): diagnostic messages and hover descriptions must never embed
 * diagram-relative line numbers (such as "at line 3", "on line 2", "before line 4", "(line 2)",
 * or "Line 3:"). Secondary locations belong in `Diagnostic.related`, not in message prose.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService } from '@mermaid-js/language-service';
import { createMermaid, type Warning } from 'mermaid';
import { resolveCorpus } from './corpus.ts';
import { readV12Messages } from './error-snapshot.ts';
import { PARITY_SUITES } from './registry.ts';

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..');
const GOLDENS_ROOT = join(REPO_ROOT, 'packages', 'language-service', 'goldens');
const CONFORMANCE_SRC = import.meta.dirname;
const CHECK_URI = 'guardrail:///check.mmd';

/**
 * Matches diagram-relative line numbers in diagnostic prose:
 * - "at line 3", "on line 2", "before line 4", "from line 5"
 * - "(line 2)", "(lines 2, 5)"
 * - "Line 3:" or "line 3 ..."
 */
const LINE_NUMBER_IN_PROSE = /\blines?\s+\d+\b/i;

function readGoldenText(source: string): { text: string; markers: number[] } {
  let text = '';
  const markers: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const c = source.charAt(i);
    if (c === '\\' && source.charAt(i + 1) === '|') {
      text += '|';
      i++;
    } else if (c === '|') {
      markers.push(text.length);
    } else {
      text += c;
    }
  }
  return { text, markers };
}

function listGoldenFiles(feature: string): readonly { id: string; path: string }[] {
  const out: { id: string; path: string }[] = [];
  for (const entry of readdirSync(GOLDENS_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(GOLDENS_ROOT, entry.name, feature);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('.mmd')) continue;
      out.push({ id: `${entry.name}/${feature}/${file}`, path: join(dir, file) });
    }
  }
  return out;
}

function listErrorSnapshots(): readonly { id: string; path: string }[] {
  const out: { id: string; path: string }[] = [];
  for (const entry of readdirSync(CONFORMANCE_SRC, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(CONFORMANCE_SRC, entry.name, '__snapshots__');
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith('-errors.md')) continue;
      out.push({ id: `${entry.name}/${file}`, path: join(dir, file) });
    }
  }
  return out;
}

interface MessageItem {
  readonly code: string;
  readonly severity?: string;
  readonly message: string;
  readonly related?: readonly { readonly message: string }[];
}

function collectViolations(
  sourceId: string,
  items: readonly MessageItem[],
  violations: string[]
): void {
  for (const d of items) {
    const kind = d.severity ?? 'warning';
    if (LINE_NUMBER_IN_PROSE.test(d.message)) {
      violations.push(`${sourceId} [${kind} ${d.code}]: ${d.message}`);
    }
    for (const r of d.related ?? []) {
      if (LINE_NUMBER_IN_PROSE.test(r.message)) {
        violations.push(`${sourceId} [related ${d.code}]: ${r.message}`);
      }
    }
  }
}

/**
 * Samples exercising grouped-warning and render-time warning paths not hit by language-service
 * facets (e.g. ishikawa `clampPerCause: false`, venn `unknownPerId: false`, c4-beta render-time
 * `C4_COLOR_INVALID`, and grouped multi-occurrence warnings).
 */
const NON_FACET_WARNING_SAMPLES: readonly {
  readonly id: string;
  readonly source: string;
  readonly parseCodes: readonly string[];
  readonly renderCodes?: readonly string[];
}[] = [
  {
    id: 'ishikawa/grouped-clamped',
    source: ['ishikawa-beta', 'Problem', '    First', '      Sub', '  Second', ' Third'].join('\n'),
    parseCodes: ['ISHIKAWA_INDENT_CLAMPED'],
  },
  {
    id: 'venn/grouped-warnings',
    source: [
      'venn-beta',
      'set A',
      'set A:3',
      'set B:-1',
      'set C:-2',
      'union A,B',
      'union B,A',
      'style Q fill:red',
      'style R fill:blue',
    ].join('\n'),
    parseCodes: ['VENN_DUPLICATE', 'VENN_INVALID_SIZE', 'VENN_UNKNOWN_TARGET'],
  },
  {
    id: 'c4beta/render-and-grouped-warnings',
    source: [
      'c4-beta',
      'person p "Customer" "Pays." "Browser"',
      'person q "Admin" "Manages." "CLI"',
      'softwareSystem s "Billing" instances "2" :::billing',
      'softwareSystem t "Ledger" instances "3" :::ledger',
      '1: p --> s : "Pays"',
      '2: q --> t : "Audits"',
      'style billing fill:lightgren, stroke:notacolor',
      'style ledger line:#7c3aed, shape:triangle',
    ].join('\n'),
    parseCodes: [
      'C4BETA_TECHNOLOGY_DROPPED',
      'C4BETA_INSTANCES_DROPPED',
      'C4BETA_STEP_IGNORED',
      'C4BETA_STYLE_IGNORED',
    ],
    renderCodes: [
      'C4BETA_TECHNOLOGY_DROPPED',
      'C4BETA_INSTANCES_DROPPED',
      'C4BETA_STEP_IGNORED',
      'C4BETA_STYLE_IGNORED',
      'C4_COLOR_INVALID',
    ],
  },
  {
    id: 'requirement/grouped-warnings',
    source: [
      'requirementDiagram',
      'style a fill:red',
      'class a c',
      'classDef default fill:blue',
      'requirement a {',
      '  id: 1',
      '}',
      'requirement a {',
      '  id: 2',
      '}',
      'element a {',
      '}',
      'a - traces -> missing1',
      'missing2 - copies -> a',
    ].join('\n'),
    parseCodes: [
      'REQUIREMENT_STYLE_DROPPED',
      'REQUIREMENT_DUPLICATE',
      'REQUIREMENT_SHARED_NAME',
      'REQUIREMENT_UNKNOWN_NODE',
    ],
  },
  {
    id: 'cynefin/grouped-warnings',
    source: [
      'cynefin-beta',
      'complex "a"',
      'complex "b"',
      'complex "c"',
      'clear "d"',
      'complex --> complex',
      'clear --> clear',
    ].join('\n'),
    parseCodes: ['CYNEFIN_DUPLICATE_DOMAIN', 'CYNEFIN_SELF_LOOP'],
  },
  {
    id: 'treemap/warnings',
    source: [
      'treemap-beta',
      '"Root"',
      '  "a": 1 "b": 2',
      '  "c": 1_000',
      '  "d": .',
      'classDef hot',
      '  "e": 3',
      '"r" ',
      '"s": 1',
    ].join('\n'),
    parseCodes: [
      'TREEMAP_ROWS_ON_ONE_LINE',
      'TREEMAP_INVALID_VALUE',
      'TREEMAP_CLASSDEF_NEXT_LINE',
      'TREEMAP_TRAILING_BLANK',
    ],
  },
  {
    id: 'treeView/warnings',
    source: [
      'treeView-beta',
      'title.txt',
      '  "a.js" b.js',
      '  "c.js" ',
      'd.js',
      '  e.js',
      '  :::highlight',
    ].join('\n'),
    parseCodes: [
      'TREEVIEW_NAME_READ_AS_TITLE',
      'TREEVIEW_NODES_ON_ONE_LINE',
      'TREEVIEW_TRAILING_BLANK',
      'TREEVIEW_ANNOTATION_NEXT_LINE',
    ],
  },
  {
    id: 'agentflow/grouped-connector-replaced',
    source: ['agentflow-beta', 'a[Start] --> b[End]', 'connector a', 'connector b'].join('\n'),
    parseCodes: ['AGENTFLOW_CONNECTOR_REPLACED'],
  },
];

describe('diagnostic and hover messages are location-free (D945, #9344)', () => {
  const service = createLanguageService();

  beforeAll(() => service.preload(), 60_000);

  it('matcher flags diagram-relative line references and allows location-free prose', () => {
    for (const bad of [
      'Unclosed label: the `[` at line 3 has no closing `]`.',
      'Duplicate id on line 2.',
      'Unclosed stereotype: the `<<` before line 4 has no closing `>>`.',
      'Already styled (line 5).',
      'Defined 2 times (lines 2, 4).',
      'Line 3: Empty node.',
      'Empty node: line 4 has no name.',
    ]) {
      expect(LINE_NUMBER_IN_PROSE.test(bad), bad).toBe(true);
    }

    for (const good of [
      'Expected a line break, got `B`.',
      'Write one item per line.',
      'Unclosed string: the `"` has no closing `"`.',
      'Styled by `style a`; later declarations win.',
      'Only 1 line is expected here.',
    ]) {
      expect(LINE_NUMBER_IN_PROSE.test(good), good).toBe(false);
    }
  });

  it('no language-service diagnostic golden embeds a line number', () => {
    const files = listGoldenFiles('diagnostics');
    expect(files.length).toBeGreaterThan(20);

    const violations: string[] = [];
    let errors = 0;
    let warnings = 0;

    for (const file of files) {
      const { text } = readGoldenText(readFileSync(file.path, 'utf8'));
      const diagnostics = service.update(CHECK_URI, text).diagnostics();
      for (const d of diagnostics) {
        if (d.severity === 'error') errors++;
        else if (d.severity === 'warning') warnings++;
      }
      collectViolations(file.id, diagnostics, violations);
    }

    expect(errors).toBeGreaterThan(0);
    expect(warnings).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('no language-service hover golden embeds a line number', () => {
    const files = listGoldenFiles('hover');
    expect(files.length).toBeGreaterThan(20);

    const violations: string[] = [];
    let hovers = 0;

    for (const file of files) {
      const { text, markers } = readGoldenText(readFileSync(file.path, 'utf8'));
      const doc = service.update(CHECK_URI, text);
      for (const offset of markers) {
        const hover = doc.hover(offset);
        if (!hover) continue;
        hovers++;
        if (LINE_NUMBER_IN_PROSE.test(hover.contents)) {
          violations.push(`${file.id}@${offset}: ${hover.contents}`);
        }
      }
    }

    expect(hovers).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('no error-corpus snapshot diagnostic embeds a line number', () => {
    const snapshots = listErrorSnapshots();
    expect(snapshots.length).toBeGreaterThan(0);

    const violations: string[] = [];
    let checked = 0;

    for (const snap of snapshots) {
      for (const [name, { source }] of readV12Messages(snap.path)) {
        const diagnostics = service.update(CHECK_URI, source).diagnostics();
        checked += diagnostics.length;
        collectViolations(`${snap.id}#${name}`, diagnostics, violations);
      }
    }

    expect(checked).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('no e2e corpus fixture diagnostic embeds a line number', async () => {
    const violations: string[] = [];
    let fixtures = 0;
    let diagnosticsCount = 0;

    for await (const item of resolveCorpus({}, PARITY_SUITES)) {
      fixtures++;
      const diagnostics = service.update(CHECK_URI, item.source).diagnostics();
      diagnosticsCount += diagnostics.length;
      collectViolations(item.id, diagnostics, violations);
    }

    expect(fixtures).toBeGreaterThan(100);
    expect(diagnosticsCount).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  }, 60_000);

  it('no non-facet grouped or render warning embeds a line number', async () => {
    const mermaid = createMermaid();
    const violations: string[] = [];

    const checkWarnings = (
      id: string,
      warnings: readonly Warning[],
      expectedCodes: readonly string[]
    ) => {
      expect(warnings.length, `${id}: expected warnings`).toBeGreaterThan(0);
      const codes = new Set(warnings.map((w) => w.code));
      for (const code of expectedCodes) {
        expect(codes.has(code), `${id}: missing ${code} in [${[...codes].join(', ')}]`).toBe(true);
      }
      collectViolations(id, warnings, violations);
    };

    for (const sample of NON_FACET_WARNING_SAMPLES) {
      const parsed = await mermaid.parse(sample.source);
      checkWarnings(`${sample.id} (parse)`, parsed.warnings, sample.parseCodes);

      const expectedRender = sample.renderCodes ?? sample.parseCodes;
      const rendered = await mermaid.render('guardrail', sample.source);
      checkWarnings(`${sample.id} (render)`, rendered.warnings, expectedRender);

      const sync = mermaid.renderSync(sample.source);
      checkWarnings(`${sample.id} (renderSync)`, sync.warnings, expectedRender);
    }

    expect(violations).toEqual([]);
  }, 60_000);
});
