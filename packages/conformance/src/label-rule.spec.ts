/**
 * The label rule of spec #1368, across every diagram type: the cross-type net over the
 * label-syntax fixture pairs. Each type's own spec (`<type>/label-syntax.spec.ts` and similar)
 * asserts what every label kind draws, way by way; this spec asserts what holds for every pair,
 * so a new type's pair is held to the rule by its files alone.
 *
 * A pair is `e2e/diagrams/<folder>/<tier>/label-syntax<name>.mmd` (default mode) and
 * `label-syntax<name>-compat.mmd` (the same source with `markdownAlwaysOn: true`). For each:
 *
 * - the twin's source is the default fixture's, apart from the setting and the description;
 * - the default fixture warns `MARKDOWN_NOT_READ` exactly once when it holds a plain label with
 *   an emphasis pair (the twin then draws more bold and italic runs), and gives no other
 *   warning; the twin gives no warning;
 * - both render to inert, well-formed SVG;
 * - the setting has an effect: the twin draws more bold and italic runs;
 * - `markdownAlwaysOn` through `initialize()`, at the top level and in each config section the
 *   resolver honours for the type, draws the twin's SVG.
 *
 * And every registered diagram type has a pair, or is listed below with the reason it has none.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KEY_TREE } from '@mermaid-js/core/config';
import { assertInert } from '@mermaid-js/core/svg';
import { MARKDOWN_NOT_READ } from '@mermaid-js/core/text/markdown-warning';
import type { InitializeConfig } from 'mermaid';
import { REPO_ROOT } from './index.ts';
import { deterministicApi } from './render-api.ts';
import { wellFormed } from './svg-props.ts';

const ROOT = join(REPO_ROOT, 'e2e/diagrams');
const TWIN = '-compat.mmd';

/**
 * Pairs whose diagram type defaults `markdownAlwaysOn` to `true` (D927): `label-syntax.mmd`
 * draws markdown by default (no warning) and its `-compat.mmd` twin sets `markdownAlwaysOn: false`
 * to draw plain labels (one `MARKDOWN_NOT_READ` warning).
 */
const DEFAULT_ON: ReadonlySet<string> = new Set([
  'architecture/nightly-check/label-syntax.mmd',
  'class-diagram/nightly-check/label-syntax.mmd',
  'er-diagram/nightly-check/label-syntax.mmd',
  'kanban/nightly-check/label-syntax.mmd',
  'mindmap/nightly-check/label-syntax.mmd',
  'requirement/nightly-check/label-syntax.mmd',
  'state-diagram-v2/nightly-check/label-syntax.mmd',
]);

/**
 * Registered types with no pair, and why. A new type is not listed here, so it fails the
 * coverage check until it adds a pair or a reason.
 */
const NO_PAIR: Readonly<Record<string, string>> = {
  // Commit ids, tags and branch names are names, not labels: drawn as written in both modes.
  gitGraph: 'names only',
  // Frame names are names; data blocks are literal (D523). Nothing it draws is a label (#1400).
  eventmodeling: 'names and literal blocks only',
  // Keys and values are JSON/YAML data, drawn as written in both modes: nothing it draws is a label.
  json: 'literal JSON data only',
  yaml: 'literal YAML data only',
  // Draws the version string and nothing an author writes.
  info: 'no author text',
  // flowchart's plugin and parser with the ELK layout: flowchart's pair covers its labels.
  'flowchart-elk': 'covered by flowchart-v2',
  // One railroad plugin reads every dialect's labels; the pair is written in EBNF.
  railroad: 'covered by railroadEbnf',
  railroadAbnf: 'covered by railroadEbnf',
  railroadPeg: 'covered by railroadEbnf',
};

/**
 * Twins whose source differs from the default fixture's in more than the setting: a label kind
 * that occurs once is a quoted markdown string in the default fixture and plain in the twin, so
 * each fixture shows that kind one way only. The twin still draws what the default fixture draws
 * with the setting on (the `initialize()` check below holds), but the pair breaks the
 * same-source rule. Changing either fixture changes its picture, so it is recorded here, as an
 * `it.fails` that turns red once the twin is rewritten from the default source.
 */
const SOURCE_DIFFERS: Readonly<Record<string, string>> = {
  'ishikawa/nightly-check/label-syntax.mmd': 'the effect (quoted there, plain in the twin)',
  'xychart/nightly-check/label-syntax.mmd':
    'the title and both axis titles (quoted there, plain in the twin)',
};

/** Types whose pair holds only names, so the setting draws nothing more. None so far. */
const NAMES_ONLY: ReadonlySet<string> = new Set<string>();

interface Pair {
  /** The default fixture's path under `e2e/diagrams`. */
  readonly id: string;
  readonly source: string;
  readonly twin: string;
}

const FILES = readdirSync(ROOT, { recursive: true, encoding: 'utf8' })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => /(^|\/)label-syntax[^/]*\.mmd$/.test(f))
  .sort();

const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

const PAIRS: Pair[] = FILES.filter((f) => !f.endsWith(TWIN)).map((id) => ({
  id,
  source: read(id),
  twin: FILES.includes(id.replace(/\.mmd$/, TWIN)) ? read(id.replace(/\.mmd$/, TWIN)) : '',
}));

/**
 * `source` without what may differ between the twins: the front matter's `description` (a
 * block scalar with its indented lines) and the `markdownAlwaysOn: true` line under `config:`,
 * with `config:` itself when nothing else is under it.
 */
function withoutSetting(source: string): string {
  const lines = source.split('\n');
  const out: string[] = [];
  let block = '';
  for (const line of lines) {
    if (block !== '' && line.startsWith(' ')) {
      if (block === 'description') continue;
    } else block = '';
    const key = /^(\w+):/.exec(line)?.[1];
    if (key) block = key;
    if (key === 'description') continue;
    if (block === 'config' && /^ {2}markdownAlwaysOn: (?:true|false)$/.test(line)) continue;
    out.push(line);
  }
  return out
    .join('\n')
    .replace(/^config:\n(?! )/m, '')
    .replace(/^---\n---\n/, '');
}

/** The lines under the front matter's `config:` key. */
function configLines(source: string): string[] {
  const lines = source.split('\n');
  const start = lines.indexOf('config:');
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && !l.startsWith(' '));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

/** The bold and italic runs an SVG draws: `<tspan>`s with a weight or an italic style. */
const emphasisRuns = (svg: string): number =>
  (svg.match(/<tspan\b[^>]*\b(font-weight|font-style="italic")/g) ?? []).length;

async function render(source: string, config: InitializeConfig = {}) {
  const r = await deterministicApi(config).render('label-rule', source, { now: 0 });
  return { ...r, codes: r.warnings.map((w) => w.code) };
}

/** The schema's sections that take `markdownAlwaysOn`. */
const SECTIONS = Object.entries(KEY_TREE)
  .filter(([, v]) => typeof v === 'object' && 'markdownAlwaysOn' in v)
  .map(([k]) => k);

/**
 * The config sections whose `markdownAlwaysOn` the resolver honours for `source`'s type: its
 * plugin's section, and the type's own on top (`swimlane` over `flowchart`, D534). Found by
 * asking `prepare()` to flip the diagram's default (`target = !defaultOn`) rather than from a
 * hand list, so a new type is covered by its registry row.
 */
async function sectionsOf(source: string, target: boolean): Promise<string[]> {
  const m = deterministicApi();
  const out: string[] = [];
  for (const section of SECTIONS) {
    const p = await m.prepare(source, {
      config: { [section]: { markdownAlwaysOn: target } } as InitializeConfig,
    });
    if (p.config.markdownAlwaysOn === target) out.push(section);
  }
  return out;
}

describe('the label rule over every label-syntax pair (#1368)', () => {
  it('finds the pairs, each with its twin', () => {
    expect(PAIRS.length).toBeGreaterThanOrEqual(30);
    for (const twin of FILES.filter((f) => f.endsWith(TWIN)))
      expect(FILES, twin).toContain(twin.slice(0, -TWIN.length) + '.mmd');
    for (const p of PAIRS) expect(p.twin, `${p.id} has no ${TWIN} twin`).not.toBe('');
    const ids = PAIRS.map((p) => p.id);
    for (const id of Object.keys(SOURCE_DIFFERS)) expect(ids, 'SOURCE_DIFFERS').toContain(id);
  });

  it('pairs every registered diagram type, or lists why it has none', async () => {
    const m = deterministicApi();
    const drawn = new Set(PAIRS.map((p) => m.detectType(p.source)));
    const registered = m
      .getRegisteredDiagramsMetadata()
      .map((d) => d.id)
      .filter((id) => id !== 'error' && id !== '---');
    const missing = registered.filter((t) => !drawn.has(t) && !(t in NO_PAIR));
    expect(missing, 'a registered type with no label-syntax pair and no reason').toEqual([]);
    for (const [type, reason] of Object.entries(NO_PAIR)) {
      expect(registered, `${type} is listed but not registered`).toContain(type);
      expect(drawn.has(type), `${type} is listed but has a pair`).toBe(false);
      const covering = /^covered by (.+)$/.exec(reason)?.[1];
      if (covering) expect(drawn, `${type}: ${reason}`).toContain(covering);
    }
  });

  for (const pair of PAIRS)
    describe(pair.id, () => {
      const defaultOn = DEFAULT_ON.has(pair.id);
      const toggled = !defaultOn;

      it('sets markdownAlwaysOn in the twin only', () => {
        expect(configLines(pair.twin)).toContain(`  markdownAlwaysOn: ${String(toggled)}`);
        expect(configLines(pair.source).filter((l) => l.includes('markdownAlwaysOn'))).toEqual([]);
      });

      const differs = SOURCE_DIFFERS[pair.id];
      (differs ? it.fails : it)(
        `has a twin with the same source apart from markdownAlwaysOn${differs ? ` (known: ${differs})` : ''}`,
        () => expect(withoutSetting(pair.twin)).toBe(withoutSetting(pair.source))
      );

      it('warns once in plain mode, never in markdown mode; both draw inert SVG', async () => {
        const base = await render(pair.source);
        const twin = await render(pair.twin);
        const plain = defaultOn ? twin : base;
        const markdown = defaultOn ? base : twin;
        const named = NAMES_ONLY.has(base.diagramType);
        expect(twin.diagramType).toBe(base.diagramType);
        expect(plain.codes).toEqual(named ? [] : [MARKDOWN_NOT_READ.code]);
        expect(markdown.codes).toEqual([]);
        for (const { svg } of [base, twin]) {
          assertInert(svg);
          expect(wellFormed(svg)).toBeUndefined();
        }
        // Markdown mode reads the plain labels' emphasis pairs, so it draws more runs.
        if (named) expect(emphasisRuns(markdown.svg)).toBe(emphasisRuns(plain.svg));
        else expect(emphasisRuns(markdown.svg)).toBeGreaterThan(emphasisRuns(plain.svg));
      });

      it('draws the twin with markdownAlwaysOn from initialize(), globally and per section', async () => {
        const { svg } = await render(pair.twin);
        const sections = await sectionsOf(pair.source, toggled);
        const setting = { markdownAlwaysOn: toggled } as const;
        expect(sections.length, 'no config section honours markdownAlwaysOn').toBeGreaterThan(0);
        expect((await render(pair.source, setting)).svg, 'globally').toBe(svg);
        for (const section of sections)
          expect(
            (await render(pair.source, { [section]: setting } as InitializeConfig)).svg,
            section
          ).toBe(svg);
      });
    });
});
