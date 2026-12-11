/**
 * Links and callbacks of mermaid-js/mermaid-v13#1636, section 3: "Click callbacks and links", for
 * each diagram type that has them. `click.spec.ts` draws each case with `securityLevel: 'loose'`,
 * which callbacks and actor menus need in both versions (v13 also needs
 * `@mermaid-js/plugin-interactions`, D554, D854). What each `securityLevel` allows is
 * `security-level.spec.ts`'s.
 *
 * Every URL is under `https://example.com/`; the spec records each request and answers it with
 * 204 No Content, so the page never leaves.
 */
import type { Intended } from './cases.ts';

/**
 * What to click: the middle of a label's text where it is drawn highest (`text`) or lowest
 * (`bottom`, such as a sequence actor's bottom box), the left edge of the shape under it, such as
 * a gantt bar (`edge`), or a link in an open actor menu (`menu`).
 */
export interface ClickTarget {
  readonly label: string;
  readonly where?: 'text' | 'bottom' | 'edge' | 'menu';
}

export interface ClickCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly targets: readonly ClickTarget[];
  readonly intended?: Intended;
}

const flow = (...lines: string[]) => ['flowchart LR', ...lines.map((l) => `  ${l}`)].join('\n');
const classes = (...lines: string[]) =>
  [
    'classDiagram',
    '  class Animal',
    '  class Dog',
    '  Animal <|-- Dog',
    ...lines.map((l) => `  ${l}`),
  ].join('\n');
const gantt = (...lines: string[]) =>
  [
    'gantt',
    '  dateFormat YYYY-MM-DD',
    '  section Work',
    '  Build the thing :t1, 2024-01-01, 10d',
    ...lines.map((l) => `  ${l}`),
  ].join('\n');
const agentflow = (...lines: string[]) =>
  [
    'agentflow-beta LR',
    '  a["Plan"]',
    '  b["Act"]',
    '  a --> b',
    ...lines.map((l) => `  ${l}`),
  ].join('\n');
const sequence = (...lines: string[]) =>
  [
    'sequenceDiagram',
    '  participant Alice',
    '  participant Bob',
    '  Alice->>Bob: hi',
    ...lines.map((l) => `  ${l}`),
  ].join('\n');

export const CLICK_CASES: readonly ClickCase[] = [
  // Flowchart.
  {
    id: 'flow-link',
    title: 'flowchart: `click A "url"`',
    text: flow('A[Go] --> B[Stay]', 'click A "https://example.com/flow"'),
    targets: [{ label: 'Go' }, { label: 'Stay' }],
  },
  {
    id: 'flow-link-blank',
    title: 'flowchart: `click A "url" _blank`',
    text: flow('A[Go] --> B', 'click A "https://example.com/flow" _blank'),
    targets: [{ label: 'Go' }],
  },
  {
    id: 'flow-href',
    title: 'flowchart: `click A href "url" "tip" _self`',
    text: flow('A[Go] --> B', 'click A href "https://example.com/flow" "tip" _self'),
    targets: [{ label: 'Go' }],
  },
  {
    id: 'flow-callback',
    title: 'flowchart: `click A callback` (the node id is passed)',
    text: flow('A[Go] --> B', 'click A callback'),
    targets: [{ label: 'Go' }],
  },
  {
    id: 'flow-callback-keyword',
    title: 'flowchart: `click A call fn()`',
    text: flow('A[Go] --> B', 'click A call fn()'),
    targets: [{ label: 'Go' }],
  },
  {
    id: 'flow-call-args',
    title: 'flowchart: `click A call fn("x, y", 2)`',
    text: flow('A[Go] --> B', 'click A call fn("x, y", 2)'),
    targets: [{ label: 'Go' }],
  },
  {
    id: 'flow-many',
    title: 'flowchart: `click A,B call fn()` on two nodes at once',
    text: flow('A[One] --> B[Two]', 'click A,B call fn()'),
    targets: [{ label: 'One' }, { label: 'Two' }],
  },
  // Class.
  {
    id: 'class-link',
    title: 'class: `link Animal "url"`',
    text: classes('link Animal "https://example.com/class"'),
    targets: [{ label: 'Animal' }, { label: 'Dog' }],
  },
  {
    id: 'class-click-href',
    title: 'class: `click Animal href "url" "tip" _blank`',
    text: classes('click Animal href "https://example.com/class" "tip" _blank'),
    targets: [{ label: 'Animal' }],
  },
  {
    id: 'class-callback',
    title: 'class: `callback Animal "fn"`',
    text: classes('callback Animal "fn"'),
    targets: [{ label: 'Animal' }],
  },
  {
    id: 'class-call',
    title: 'class: `click Animal call fn("x")`',
    text: classes('click Animal call fn("x")'),
    targets: [{ label: 'Animal' }],
  },
  // Gantt.
  {
    id: 'gantt-href',
    title: 'gantt: `click t1 href "url"`, on the label and on the bar',
    text: gantt('click t1 href "https://example.com/gantt"'),
    targets: [{ label: 'Build the thing' }, { label: 'Build the thing', where: 'edge' }],
  },
  {
    id: 'gantt-call',
    title: 'gantt: `click t1 call fn("x")`, on the label and on the bar',
    text: gantt('click t1 call fn("x")'),
    targets: [{ label: 'Build the thing' }, { label: 'Build the thing', where: 'edge' }],
  },
  // Agentflow.
  {
    id: 'agentflow-link',
    title: 'agentflow: `click a "url"`',
    text: agentflow('click a "https://example.com/agentflow"'),
    targets: [{ label: 'Plan' }, { label: 'Act' }],
  },
  {
    id: 'agentflow-callback',
    title: 'agentflow: `click b fn`',
    text: agentflow('click b fn'),
    targets: [{ label: 'Act' }],
  },
  // Sequence actor menus.
  {
    id: 'sequence-link',
    title: 'sequence: `link Alice: Dashboard @ url`, the menu and its link',
    text: sequence('link Alice: Dashboard @ https://example.com/dashboard'),
    targets: [{ label: 'Alice' }, { label: 'Dashboard', where: 'menu' }],
  },
  {
    id: 'sequence-links',
    title: 'sequence: `links Alice: {…}` with two links',
    text: sequence(
      'links Alice: {"Repo": "https://example.com/repo", "Docs": "https://example.com/docs"}'
    ),
    targets: [{ label: 'Alice' }, { label: 'Docs', where: 'menu' }],
  },
  {
    id: 'sequence-bottom',
    title: "sequence: a click on the actor's bottom box",
    text: sequence('link Alice: Dashboard @ https://example.com/dashboard'),
    targets: [{ label: 'Alice', where: 'bottom' }],
    intended: {
      reason:
        'v12 binds the actor menu to the top box only (`if (!isFooter)`). v13 binds it to the ' +
        "participant's top and bottom box, so a click on either opens the same menu.",
      ref: 'D906',
    },
  },
  {
    id: 'sequence-toggle',
    title: 'sequence: a second click on the actor closes its menu',
    text: sequence('link Alice: Dashboard @ https://example.com/dashboard'),
    targets: [{ label: 'Alice' }, { label: 'Alice' }],
  },
];
