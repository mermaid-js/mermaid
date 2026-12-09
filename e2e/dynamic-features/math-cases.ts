/**
 * Math of mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the math
 * part. TeX between `$$` in a label is typeset by KaTeX into MathML in v12, and by MathJax into
 * SVG paths in v13 (`@mermaid-js/plugin-math`, D175). The markup cannot match, so `math.spec.ts`
 * compares what a reader gets: which labels hold a formula, how large each is drawn, and the
 * text around it.
 *
 * Only labels that v12 typesets are here: flowchart nodes and edge labels, sequence messages,
 * notes and participants, class and state labels.
 */
import type { Intended } from './cases.ts';

export interface MathCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly intended?: Intended;
}

export const MATH_CASES: readonly MathCase[] = [
  {
    id: 'flowchart-node',
    title: 'flowchart: a node that is a formula, `A["$$x^2$$"]`',
    text: ['flowchart LR', '  A["$$x^2$$"] --> B'].join('\n'),
  },
  {
    id: 'flowchart-mixed',
    title: 'flowchart: text around a formula, `A["Area $$\\pi r^2$$ here"]`',
    text: ['flowchart LR', '  A["Area $$\\pi r^2$$ here"] --> B'].join('\n'),
  },
  {
    id: 'flowchart-large',
    title: 'flowchart: a tall formula, a sum and a fraction',
    text: ['flowchart LR', '  A["$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$"] --> B'].join('\n'),
    intended: {
      reason:
        "v12's size is the browser's MathML layout of KaTeX's output: 91 × 27 in Chromium, 93 × 37 " +
        'in WebKit. v13 draws MathJax paths, 115 × 41 in every browser, which is within range of ' +
        "WebKit's but 1.5 times Chromium's height.",
      ref: 'D175',
    },
  },
  {
    id: 'flowchart-edge',
    title: 'flowchart: an edge label that is a formula',
    text: ['flowchart LR', '  A -->|"$$\\frac{a}{b}$$"| B'].join('\n'),
  },
  {
    id: 'sequence-message',
    title: 'sequence: a message that is a formula',
    text: ['sequenceDiagram', '  Alice->>Bob: $$\\alpha + \\beta$$'].join('\n'),
  },
  {
    id: 'sequence-note',
    title: 'sequence: a note that is a formula',
    text: ['sequenceDiagram', '  Alice->>Bob: hi', '  Note over Alice: $$\\sqrt{x}$$'].join('\n'),
  },
  {
    id: 'sequence-participant',
    title: 'sequence: a participant named by a formula',
    text: ['sequenceDiagram', '  participant A as $$\\gamma$$', '  A->>B: hi'].join('\n'),
    intended: {
      reason:
        'v12 typesets the participant in the top box only: the bottom box is left empty, and the ' +
        'TeX stays in a hidden fallback `<text>`. v13 typesets it in both boxes, as it does every ' +
        'label core lays out (MIGRATION.md, KaTeX math).',
      ref: 'D176',
    },
  },
  {
    id: 'class-label',
    title: 'class: a class whose label is a formula',
    text: ['classDiagram', '  class A["$$x_1$$"]', '  class B', '  A --> B'].join('\n'),
  },
  {
    id: 'state-label',
    title: 'state: a state described by a formula',
    text: ['stateDiagram-v2', '  S1: $$x_1$$', '  S1 --> S2'].join('\n'),
  },
  {
    id: 'invalid-tex',
    title: 'flowchart: TeX that does not parse, `$$\\frac{a$$`',
    text: ['flowchart LR', '  A["$$\\frac{a$$"] --> B'].join('\n'),
    intended: {
      reason:
        "v12's render throws KaTeX's parse error, so nothing is drawn. v13 draws the diagram, " +
        'shows the span as written and warns `MATH_ERROR` with MathJax\'s message.',
      ref: 'D175',
    },
  },
  {
    id: 'hostile-href',
    title: 'flowchart: `\\href` to a `javascript:` URL in a formula',
    text: ['flowchart LR', '  A["$$\\href{javascript:window.pwned=true}{x}$$"] --> B'].join('\n'),
    intended: {
      reason:
        'v12 draws `\\href` in red, with no link and no `x`: KaTeX does not trust the command. v13 does not ' +
        'load MathJax\'s `html` package, so `\\href` is an undefined control sequence: the span is ' +
        'shown as written and warns `MATH_ERROR`. No script runs in either.',
      ref: 'D175, R-SEC-2',
    },
  },
];
