/**
 * D927 (#9275), amended by D938 (#9303): per-diagram `markdownAlwaysOn` defaults across the 6
 * default-on types (`er`, `requirement`, `kanban`, `architecture`, `mindmap`, `state`), opt-out
 * precedence (`initialize`, front matter, section-scoped), realistic edge cases, and confirmation
 * that non-default types (including `class`) stay `markdownAlwaysOn: false`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid, type InitializeConfig } from 'mermaid';
import { MARKDOWN_NOT_READ } from '@mermaid-js/core/text/markdown-warning';
import { REPO_ROOT } from './index.ts';
import { parseSvg, type SvgElement } from './svg-tree.ts';

interface DefaultOnCase {
  readonly type: string;
  readonly section: string;
  readonly source: string;
  readonly expectedPlainText: string;
}

const DEFAULT_ON_CASES: readonly DefaultOnCase[] = [
  {
    type: 'er',
    section: 'er',
    source: [
      'erDiagram',
      '  "This **is** _Markdown_" {',
      '    int user_id PK "see `code` and [docs](https://example.com)"',
      '  }',
    ].join('\n'),
    expectedPlainText: 'This **is** _Markdown_',
  },
  {
    type: 'requirement',
    section: 'requirement',
    source: [
      'requirementDiagram',
      '  requirement "**bold req**" {',
      '    id: 1',
      '    text: "_ital_ and `code` with [link](https://example.com)"',
      '    risk: high',
      '    verifymethod: test',
      '  }',
    ].join('\n'),
    expectedPlainText: '**bold req**',
  },
  {
    type: 'kanban',
    section: 'kanban',
    source: [
      'kanban',
      '  col1[**Todo** _items_]',
      '    card1["Fix `auth` [bug](https://example.com)"]@{ ticket: "PROJ-123", assigned: "alice_dev" }',
    ].join('\n'),
    expectedPlainText: '**Todo** _items_',
  },
  {
    type: 'architecture',
    section: 'architecture',
    source: [
      'architecture-beta',
      '  group g1(cloud)[**Cloud** _tier_]',
      '  service s1(server)["my_service `api` [docs](https://example.com)"] in g1',
    ].join('\n'),
    expectedPlainText: '**Cloud** _tier_',
  },
  {
    type: 'mindmap',
    section: 'mindmap',
    source: [
      'mindmap',
      '  root((**Root** _topic_))',
      '    c1["child with `code` and [link](https://example.com)"]',
      '    snake_case_node',
    ].join('\n'),
    expectedPlainText: '**Root** _topic_',
  },
  {
    type: 'state',
    section: 'state',
    source: [
      'stateDiagram-v2',
      '  [*] --> S1',
      '  state "**Active** _state_" as S1',
      '  S1 --> S2 : run `job` [ref](https://example.com)',
      '  S2 --> [*]',
    ].join('\n'),
    expectedPlainText: '**Active** _state_',
  },
];

const DEFAULT_OFF_SAMPLES: readonly { readonly name: string; readonly source: string }[] = [
  { name: 'class', source: 'classDiagram\n  class A["**plain** _text_"]' },
  { name: 'flowchart', source: 'flowchart LR\n  A[**plain** _text_]' },
  { name: 'agentflow', source: 'agentflow LR\n  A[**plain** _text_]' },
  {
    name: 'swimlane',
    source: 'swimlane-beta\n  subgraph L1[**lane**]\n    A[**plain** _text_]\n  end',
  },
  { name: 'usecase', source: 'usecase-beta\n  UC1("**plain** _text_")' },
  { name: 'sequence', source: 'sequenceDiagram\n  Alice->>Bob: **plain** _text_' },
  { name: 'c4', source: 'C4Context\n  Person(p1, "**plain** _text_")' },
  { name: 'gantt', source: 'gantt\n  title **plain** _text_\n  Task :a1, 2024-01-01, 2d' },
  { name: 'block', source: 'block-beta\n  a["**plain** _text_"]' },
  { name: 'pie', source: 'pie\n  "**plain** _text_" : 50\n  "Other" : 50' },
];

async function render(source: string, config: InitializeConfig = {}) {
  const m = createMermaid();
  m.initialize({ deterministic: true, ...config });
  return m.render('d925', source);
}

const notReadCodes = (warnings: readonly { readonly code: string }[]): string[] =>
  warnings.map((w) => w.code).filter((c) => c === MARKDOWN_NOT_READ.code);

const withFrontMatter = (yamlConfig: string, source: string): string =>
  `---\nconfig:\n${yamlConfig}\n---\n${source}`;

/** Visible text inside `<text>` elements via XML parsing, ignoring SVG attributes. */
const textContent = (el: SvgElement): string => el.text ?? el.children.map(textContent).join('');

const visibleTexts = (svg: string): string =>
  parseSvg(svg).find({ tag: 'text' }).map(textContent).join('\n');

describe('per-diagram markdownAlwaysOn defaults (D927)', () => {
  describe.each(DEFAULT_ON_CASES)('$type defaults markdownAlwaysOn to true', (c) => {
    it('resolves markdownAlwaysOn: true via prepare() and formats plain markdown without warning', async () => {
      const m = createMermaid();
      m.initialize({ deterministic: true });
      const prepared = await m.prepare(c.source);
      expect(prepared.config.markdownAlwaysOn).toBe(true);

      const { svg, warnings } = await m.render('d925', c.source);
      expect(notReadCodes(warnings)).toEqual([]);
      expect(svg).toContain('font-weight="bold"');
      expect(svg).toContain('font-style="italic"');
      expect(svg).toContain('monospace');
      expect(svg).toContain('href="https://example.com"');
      expect(visibleTexts(svg)).not.toContain(c.expectedPlainText);
    });

    it('opts out via initialize() globally and per section, restoring plain text and warning', async () => {
      for (const config of [
        { markdownAlwaysOn: false },
        { [c.section]: { markdownAlwaysOn: false } },
      ] as InitializeConfig[]) {
        const { svg, warnings } = await render(c.source, config);
        expect(notReadCodes(warnings), JSON.stringify(config)).toEqual([MARKDOWN_NOT_READ.code]);
        expect(svg, JSON.stringify(config)).toContain(c.expectedPlainText);
        expect(svg, JSON.stringify(config)).not.toContain('href="https://example.com"');
      }
    });

    it('opts out via front matter globally and per section', async () => {
      const sources = [
        withFrontMatter('  markdownAlwaysOn: false', c.source),
        withFrontMatter(`  ${c.section}:\n    markdownAlwaysOn: false`, c.source),
      ];
      for (const src of sources) {
        const { svg, warnings } = await render(src);
        expect(notReadCodes(warnings)).toEqual([MARKDOWN_NOT_READ.code]);
        expect(svg).toContain(c.expectedPlainText);
      }
    });

    it('lets front matter re-enable markdown over initialize({ markdownAlwaysOn: false })', async () => {
      const src = withFrontMatter(`  ${c.section}:\n    markdownAlwaysOn: true`, c.source);
      const { svg, warnings } = await render(src, { markdownAlwaysOn: false });
      expect(notReadCodes(warnings)).toEqual([]);
      expect(svg).toContain('font-weight="bold"');
      expect(svg).toContain('href="https://example.com"');
    });
  });

  describe('realistic edge cases on default-on types', () => {
    it('ER keeps snake_case literal while formatting __dunder__ and entity/rel markdown', async () => {
      const src = [
        'erDiagram',
        '  USER_ACCOUNT {',
        '    int user_id PK "primary key"',
        '    string __internal__',
        '  }',
      ].join('\n');
      const { svg, warnings } = await render(src);
      expect(notReadCodes(warnings)).toEqual([]);
      expect(visibleTexts(svg)).toContain('user_id');
      expect(svg).toMatch(/<tspan\b[^>]*font-weight="bold"[^>]*>internal<\/tspan>/);
    });

    it('kanban and architecture keep hyphenated IDs and snake_case identifiers literal', async () => {
      const kb = await render(DEFAULT_ON_CASES[2]!.source);
      expect(kb.svg).toContain('>PROJ-123<');
      expect(kb.svg).toContain('>alice_dev<');

      const arch = await render(DEFAULT_ON_CASES[3]!.source);
      expect(arch.svg).toContain('my_service');
    });

    it('class keeps -String sku and - String id literal by default (D938, #9303)', async () => {
      const src = readFileSync(
        join(
          REPO_ROOT,
          'e2e/diagrams/class-diagram/nightly-check/9303-private-visibility-space.mmd'
        ),
        'utf8'
      );
      const plain = await render(src);
      expect(notReadCodes(plain.warnings)).toEqual([]);
      expect(plain.svg).toContain('>-String sku<');
      expect(plain.svg).toContain('>- String id<');
      expect(plain.svg).not.toContain('• String id');

      const on = await render(src, { class: { markdownAlwaysOn: true } });
      expect(on.svg).toContain('>-String sku<');
      expect(on.svg).toContain('• String id');
    });

    it('state formats single-line, multi-line described, and composite states consistently', async () => {
      const src = [
        'stateDiagram-v2',
        '  state "**Comp** _title_" as C {',
        '    S1 : **line1**',
        '    S1 : _line2_',
        '  }',
      ].join('\n');
      const { svg, warnings } = await render(src);
      expect(notReadCodes(warnings)).toEqual([]);
      expect(svg).toContain('>Comp<');
      expect(svg).toContain('>line1<');
      expect(svg).toContain('>line2<');
      expect(svg).not.toContain('**');
    });
  });

  describe.each(DEFAULT_OFF_SAMPLES)('$name keeps markdownAlwaysOn: false by default', (c) => {
    it('draws plain markers as written and emits MARKDOWN_NOT_READ', async () => {
      const m = createMermaid();
      m.initialize({ deterministic: true });
      const prepared = await m.prepare(c.source);
      expect(prepared.config.markdownAlwaysOn).toBe(false);

      const { svg, warnings } = await m.render('d925-off', c.source);
      expect(notReadCodes(warnings)).toEqual([MARKDOWN_NOT_READ.code]);
      expect(svg).toContain('**plain** _text_');
    });
  });
});
