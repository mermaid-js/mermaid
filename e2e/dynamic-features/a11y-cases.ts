/**
 * Accessibility of mermaid-js/mermaid-v13#1636, section 3: "Accessibility". `a11y.spec.ts` draws
 * one diagram per type with `accTitle` and `accDescr`, and compares the accessible name and
 * description the SVG gets, its `aria-roledescription`, and what happens with two copies on one
 * page. The keyboard cases compare the order Tab reaches links in, and where Enter goes.
 *
 * v13 gives every diagram `role="img"`, where v12 gave most `graphics-document document` (D29,
 * MIGRATION.md); the spec reports the role and does not compare it.
 */
import type { Intended } from './cases.ts';

export interface A11yCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /** Tab presses to record, for a case about the keyboard. */
  readonly tabs?: number;
  readonly intended?: Intended;
}

const TITLE = 'Accessible title';
const DESC = 'Accessible description';
/** The diagram's header line, then `accTitle` and `accDescr`, then its body. */
const acc = (header: string, ...body: string[]) =>
  [header, `  accTitle: ${TITLE}`, `  accDescr: ${DESC}`, ...body.map((l) => `  ${l}`)].join('\n');

export const A11Y_CASES: readonly A11yCase[] = [
  {
    id: 'flowchart',
    title: 'flowchart',
    text: acc('flowchart LR', 'A --> B'),
    intended: {
      reason:
        "v12's `aria-roledescription` is `flowchart-v2`, the renderer's name; v13's is " +
        '`flowchart`. Only the flowchart output table in MIGRATION.md records it; no decision names it.',
      ref: 'MIGRATION.md (flowchart output)',
    },
  },
  {
    id: 'flowchart-block',
    title: 'flowchart: `accDescr { … }` over two lines',
    text: [
      'flowchart LR',
      `  accTitle: ${TITLE}`,
      '  accDescr {',
      '    First line',
      '    second line',
      '  }',
      '  A --> B',
    ].join('\n'),
    intended: {
      reason:
        "v12's `aria-roledescription` is `flowchart-v2`, the renderer's name; v13's is " +
        '`flowchart`. Only the flowchart output table in MIGRATION.md records it; no decision names it.',
      ref: 'MIGRATION.md (flowchart output)',
    },
  },
  { id: 'sequence', title: 'sequence', text: acc('sequenceDiagram', 'Alice->>Bob: hi') },
  { id: 'class', title: 'class', text: acc('classDiagram', 'Animal <|-- Dog') },
  { id: 'state', title: 'state', text: acc('stateDiagram-v2', '[*] --> S1', 'S1 --> [*]') },
  { id: 'er', title: 'ER', text: acc('erDiagram', 'CUSTOMER ||--o{ ORDER : places') },
  {
    id: 'gantt',
    title: 'gantt',
    text: acc('gantt', 'dateFormat YYYY-MM-DD', 'section S', 'Task :t1, 2024-01-01, 3d'),
  },
  { id: 'pie', title: 'pie', text: acc('pie', '"A" : 40', '"B" : 60') },
  {
    id: 'journey',
    title: 'journey',
    text: acc('journey', 'section Go', 'Walk: 5: Me'),
  },
  { id: 'gitgraph', title: 'gitGraph', text: acc('gitGraph', 'commit', 'commit') },
  {
    id: 'mindmap',
    title: 'mindmap: both read `accTitle` as the root, and refuse the diagram',
    text: acc('mindmap', 'root((Root))', '  Child'),
  },
  {
    id: 'timeline',
    title: 'timeline',
    text: acc('timeline', '2024 : Event'),
    intended: {
      reason:
        'v12 parsed `accTitle` and `accDescr` in a timeline and never wrote them; v13 gives the ' +
        'SVG its title and description.',
      ref: 'D133',
    },
  },
  {
    id: 'quadrant',
    title: 'quadrantChart',
    text: acc('quadrantChart', 'x-axis Low --> High', 'y-axis Low --> High', 'A: [0.3, 0.6]'),
  },
  {
    id: 'xychart',
    title: 'xychart',
    text: acc('xychart-beta', 'x-axis [a, b]', 'bar [1, 2]'),
  },
  {
    id: 'requirement',
    title: 'requirement',
    text: acc('requirementDiagram', 'requirement r1 {', '  id: 1', '  text: t', '}'),
  },
  {
    id: 'c4',
    title: 'C4',
    text: acc('C4Context', 'Person(p, "Person")', 'System(s, "System")', 'Rel(p, s, "Uses")'),
    intended: {
      reason:
        'v12 drew `accTitle` as the visible title and left the accessible name empty; v13 makes it ' +
        'the accessible name only.',
      ref: 'D453',
    },
  },
  { id: 'block', title: 'block: both refuse `accTitle`', text: acc('block-beta', 'a b') },
  { id: 'packet', title: 'packet', text: acc('packet-beta', '0-15: "Source"') },
  {
    id: 'architecture',
    title: 'architecture',
    text: acc('architecture-beta', 'service a(server)[A]', 'service b(disk)[B]', 'a:R -- L:b'),
  },
  {
    id: 'kanban',
    title: 'kanban',
    text: acc('kanban', 'todo[Todo]', '  t1[Task]'),
    intended: {
      reason:
        "v12's kanban grammar had no `accTitle` or `accDescr`: it drew each line as a card, and " +
        'the SVG had no name. v13 reads both.',
      ref: 'D742',
    },
  },
  {
    id: 'radar',
    title: 'radar',
    text: acc('radar-beta', 'axis a, b, c', 'curve c1{1, 2, 3}'),
  },
  { id: 'treemap', title: 'treemap', text: acc('treemap-beta', '"A": 10', '"B": 20') },
  // The keyboard.
  {
    id: 'keyboard-links',
    title: 'flowchart: Tab through three links, then Enter',
    text: [
      'flowchart LR',
      '  A[One] --> B[Two] --> C[Three]',
      '  click A "https://example.com/one"',
      '  click B "https://example.com/two"',
      '  click C "https://example.com/three"',
    ].join('\n'),
    tabs: 3,
    intended: {
      reason:
        "v12's `aria-roledescription` is `flowchart-v2`, the renderer's name; v13's is " +
        '`flowchart`. Only the flowchart output table in MIGRATION.md records it; no decision names it.',
      ref: 'MIGRATION.md (flowchart output)',
    },
  },
  {
    id: 'keyboard-class',
    title: 'class: Tab through two links, then Enter',
    text: [
      'classDiagram',
      '  Animal <|-- Dog',
      '  link Animal "https://example.com/animal"',
      '  link Dog "https://example.com/dog"',
    ].join('\n'),
    tabs: 2,
  },
];
