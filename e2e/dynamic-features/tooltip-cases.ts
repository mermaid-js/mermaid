/**
 * Tooltips and hover of mermaid-js/mermaid-v13#1636, section 3: "Tooltips and hover". Each case
 * is drawn in v12 and in v13, each node is hovered with the mouse, and what the user is shown
 * is compared (`tooltips.spec.ts`).
 *
 * v12 shows a tooltip as an HTML `div.mermaidTooltip` that appears on `mouseover`, filled with
 * the sanitized tooltip as HTML. v13 writes it as an SVG `<title>` in the node, which the
 * browser shows itself (D23). The spec reads the text of whichever the version has.
 */
import type { Intended } from './cases.ts';

export interface TooltipCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  /** The `securityLevel` to set; unset by default. */
  readonly securityLevel?: string;
  /**
   * `tooltips`: hover each node and read its tooltip. `slices`: hover each pie slice. `titles`:
   * read each `circle > title`, which both versions write and the browser shows (journey's
   * actor dots).
   */
  readonly kind: 'tooltips' | 'slices' | 'titles';
  readonly intended?: Intended;
}

const flow = (...lines: string[]) =>
  ['flowchart LR', '  A --> B', ...lines.map((l) => `  ${l}`)].join('\n');

/** v12 shows tooltip markup as HTML, v13 as the text it is (D23). */
const AS_TEXT: Intended = {
  reason:
    'v12 fills its tooltip `div` with the tooltip as sanitized HTML, so tags are drawn. v13 ' +
    'writes the tooltip into an SVG `<title>`, which holds text only: the browser shows the ' +
    'markup as text.',
  ref: 'D23',
};

export const TOOLTIP_CASES: readonly TooltipCase[] = [
  {
    id: 'flowchart-link',
    title: 'flowchart: a link with a tooltip, `click A "https://example.com/a" "Tip for A"`',
    text: flow('click A "https://example.com/a" "Tip for A"'),
    kind: 'tooltips',
  },
  {
    id: 'flowchart-callback',
    title: 'flowchart: a callback with a tooltip, `click A cb "Tip for A"` (`loose`)',
    text: flow('click A cb "Tip for A"'),
    securityLevel: 'loose',
    kind: 'tooltips',
  },
  {
    id: 'flowchart-href',
    title: 'flowchart: `click A href "https://example.com/a" "Tip for A"`',
    text: flow('click A href "https://example.com/a" "Tip for A"'),
    kind: 'tooltips',
  },
  {
    id: 'flowchart-target',
    title:
      'flowchart: a tooltip and a target, `click A "https://example.com/a" "Tip for A" _blank`',
    text: flow('click A "https://example.com/a" "Tip for A" _blank'),
    kind: 'tooltips',
  },
  {
    id: 'flowchart-call',
    title: 'flowchart: `click A call cb() "Tip for A"` (`loose`)',
    text: flow('click A call cb() "Tip for A"'),
    securityLevel: 'loose',
    kind: 'tooltips',
  },
  {
    id: 'flowchart-two',
    title: 'flowchart: two nodes, each with its own tooltip',
    text: flow(
      'click A "https://example.com/a" "First"',
      'click B "https://example.com/b" "Second"'
    ),
    kind: 'tooltips',
  },
  {
    id: 'flowchart-markup',
    title: 'flowchart: a tooltip with markup, `"<b>bold</b> tip"`',
    text: flow('click A "https://example.com/a" "<b>bold</b> tip"'),
    kind: 'tooltips',
    intended: AS_TEXT,
  },
  {
    id: 'flowchart-hostile',
    title: 'flowchart: a tooltip with an `onerror` handler',
    text: flow('click A "https://example.com/a" "<img src=x onerror=window.pwned=true> hi"'),
    kind: 'tooltips',
    intended: AS_TEXT,
  },
  {
    id: 'class-link',
    title: 'class: `click Animal href "https://example.com/a" "Tip for Animal"`',
    text: [
      'classDiagram',
      '  class Animal',
      '  class Dog',
      '  Animal <|-- Dog',
      '  click Animal href "https://example.com/a" "Tip for Animal"',
    ].join('\n'),
    kind: 'tooltips',
  },
  {
    id: 'class-link-keyword',
    title: 'class: `link Animal "https://example.com/a" "Tip for Animal"`',
    text: [
      'classDiagram',
      '  class Animal',
      '  class Dog',
      '  Animal <|-- Dog',
      '  link Animal "https://example.com/a" "Tip for Animal"',
    ].join('\n'),
    kind: 'tooltips',
  },
  {
    id: 'class-call',
    title: 'class: `click Animal call cb() "Tip for Animal"` (`loose`)',
    text: [
      'classDiagram',
      '  class Animal',
      '  class Dog',
      '  Animal <|-- Dog',
      '  click Animal call cb() "Tip for Animal"',
    ].join('\n'),
    securityLevel: 'loose',
    kind: 'tooltips',
  },
  {
    id: 'class-callback',
    title: 'class: `callback Dog "cb" "Tip for Dog"` (`loose`)',
    text: [
      'classDiagram',
      '  class Animal',
      '  class Dog',
      '  Animal <|-- Dog',
      '  callback Dog "cb" "Tip for Dog"',
    ].join('\n'),
    securityLevel: 'loose',
    kind: 'tooltips',
  },
  {
    id: 'state-link',
    title: 'state: `click S1 "https://example.com/a" "Tip for S1"`',
    text: [
      'stateDiagram-v2',
      '  S1 --> S2',
      '  click S1 "https://example.com/a" "Tip for S1"',
    ].join('\n'),
    kind: 'tooltips',
  },
  {
    id: 'agentflow-link',
    title: 'agentflow: `click a "https://example.com/a" "Tip for Plan"`',
    text: [
      'agentflow-beta LR',
      '  a["Plan"]',
      '  b["Act"]',
      '  a --> b',
      '  click a "https://example.com/a" "Tip for Plan"',
    ].join('\n'),
    kind: 'tooltips',
  },
  {
    id: 'agentflow-callback',
    title: 'agentflow: `click b cb "Tip for Act"` (`loose`)',
    text: [
      'agentflow-beta LR',
      '  a["Plan"]',
      '  b["Act"]',
      '  a --> b',
      '  click b cb "Tip for Act"',
    ].join('\n'),
    securityLevel: 'loose',
    kind: 'tooltips',
  },
  {
    id: 'journey-actors',
    title: "journey: each actor's dot on a task names the actor",
    text: [
      'journey',
      '  title My day',
      '  section Morning',
      '    Make tea: 5: Me, Cat',
      '    Go upstairs: 3: Me',
      '  section Work',
      '    Do work: 1: Me, Boss',
    ].join('\n'),
    kind: 'titles',
  },
  {
    id: 'pie-hover',
    title: 'pie: `highlightSlice: hover` enlarges the slice under the mouse, and restores it',
    text: [
      '---',
      'config:',
      '  pie:',
      '    highlightSlice: hover',
      '---',
      'pie',
      '  "Dogs": 60',
      '  "Cats": 40',
    ].join('\n'),
    kind: 'slices',
    intended: {
      reason:
        "v13's default theme draws pie slices with no opacity (`pieOpacity: 1`), so hovering, " +
        "which makes a slice opaque, changes only its scale. v12's look, slices at 0.7, is the " +
        '`classic` theme. The scale must still match v12: the spec checks it on its own.',
      ref: 'D909',
    },
  },
];
