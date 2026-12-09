/**
 * HTML labels of mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the
 * HTML labels part. v12 draws flowchart labels as HTML in a `<foreignObject>` by default
 * (`htmlLabels: true`); v13 does it once `@mermaid-js/plugin-html-labels` is registered (D694,
 * D696). `html-labels.spec.ts` compares what each label holds once the diagram is mounted.
 *
 * Every case renders with the default `securityLevel`. A small inline PNG stands in for an image,
 * so nothing is fetched.
 */
import type { Intended } from './cases.ts';

export interface HtmlLabelCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly intended?: Intended;
}

/** A 2 × 2 red PNG. */
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwHwyBNBgAAB6+BvrEXzmyAAAAAElFTkSuQmCC';

const flow = (...lines: string[]) => ['flowchart LR', ...lines.map((l) => `  ${l}`)].join('\n');

export const HTML_LABEL_CASES: readonly HtmlLabelCase[] = [
  {
    id: 'plain',
    title: 'flowchart: a plain label, `A[Plain text]`',
    text: flow('A[Plain text] --> B'),
  },
  {
    id: 'format',
    title: 'flowchart: `<b>`, `<i>`, `<u>` and `<s>` in a label',
    text: flow('A["<b>bold</b> <i>italic</i> <u>under</u> <s>strike</s>"] --> B'),
  },
  {
    id: 'br',
    title: 'flowchart: line breaks, `<br>` and `<br/>`',
    text: flow('A["one<br>two<br/>three"] --> B'),
  },
  {
    id: 'markdown',
    title: 'flowchart: a markdown string, `` "`**bold** and _italic_`" ``',
    text: flow('A["`**bold** and _italic_`"] --> B'),
  },
  {
    id: 'edge',
    title: 'flowchart: HTML in an edge label',
    text: flow('A -->|"<b>yes</b> or <i>no</i>"| B'),
  },
  {
    id: 'subgraph',
    title: 'flowchart: HTML in a subgraph title',
    text: flow('subgraph S["<i>Group</i> title"]', '  A --> B', 'end'),
  },
  {
    id: 'link',
    title: "flowchart: a link, `<a href='https://example.com'>`",
    text: flow(`A["see <a href='https://example.com'>site</a>"] --> B`),
  },
  {
    id: 'link-blank',
    title: "flowchart: a link that opens a new window, `target='_blank'`",
    text: flow(`A["<a href='https://example.com' target='_blank'>site</a>"] --> B`),
  },
  {
    id: 'link-javascript',
    title: 'flowchart: a `javascript:` link',
    text: flow(`A["<a href='javascript:window.pwned=true'>click</a>"] --> B`),
  },
  {
    id: 'image',
    title: "flowchart: an inline PNG, `<img src='data:image/png…' width='20'>`",
    text: flow(`A["<img src='${PNG}' width='20'> picture"] --> B`),
    intended: {
      reason:
        "v12 sizes an image beside text to the label's width and ignores its `width` " +
        'attribute (120 × 120 here). v13 keeps the width the author set (20 × 20).',
      ref: 'D858',
    },
  },
  {
    id: 'image-auto',
    title: 'flowchart: an inline PNG with no width, beside text',
    text: flow(`A["<img src='${PNG}'> picture"] --> B`),
  },
  {
    id: 'image-alone',
    title: 'flowchart: an inline PNG with no width, alone in its label',
    text: flow(`A["<img src='${PNG}'>"] --> B`),
  },
  {
    id: 'list',
    title: 'flowchart: a list, `<ul><li>…</li></ul>`',
    text: flow('A["<ul><li>one</li><li>two</li></ul>"] --> B'),
  },
  {
    id: 'table',
    title: 'flowchart: a table',
    text: flow('A["<table><tr><td>a</td><td>b</td></tr></table>"] --> B'),
  },
  {
    id: 'style',
    title: "flowchart: an inline style, `<span style='color:red'>`",
    text: flow(`A["<span style='color:red'>red</span> text"] --> B`),
  },
  {
    id: 'generic',
    title: 'flowchart: text shaped like a tag, `List<T>`',
    text: flow('A["List<T>"] --> B'),
    intended: {
      reason:
        "v12's DOMPurify reads `<T>` as an element and drops it, leaving `List`. v13 shows text " +
        'shaped like a tag that is not on its list as written.',
      ref: 'D694, D854',
    },
  },
  {
    id: 'onerror',
    title: 'flowchart: `<img onerror>` that would run script, alone in its label',
    text: flow('A["<img src=x onerror=window.pwned=true>"] --> B'),
  },
  {
    id: 'script',
    title: 'flowchart: `<script>` in a label',
    text: flow('A["<script>window.pwned=true</script>text"] --> B'),
  },
  {
    id: 'iframe',
    title: 'flowchart: `<iframe>` in a label',
    text: flow(`A["<iframe src='https://example.com'></iframe>frame"] --> B`),
    intended: {
      reason:
        'v12 drops the `<iframe>` and shows `frame`. v13 shows a tag that is not on its list as ' +
        'written, so the reader sees the markup.',
      ref: 'D694, D854',
    },
  },
  {
    id: 'off',
    title: 'flowchart: `htmlLabels: false` in the diagram',
    text: ['%%{init: {"htmlLabels": false}}%%', flow('A["<b>bold</b> text"] --> B')].join('\n'),
    intended: {
      reason:
        'With `htmlLabels: false` v12 draws SVG text that shows `<b>` and `</b>` as written. v13 ' +
        'draws `bold` in bold, as core does for `<b>` in every label.',
      ref: 'R-TEXT-3, D566',
    },
  },
  {
    id: 'class',
    title: 'class: HTML in a class label',
    text: ['classDiagram', '  class A["<b>bold</b> class"]', '  A --> B'].join('\n'),
  },
  {
    id: 'state',
    title: 'state: HTML in a state description',
    text: ['stateDiagram-v2', '  S1: <b>bold</b> state', '  S1 --> S2'].join('\n'),
  },
  {
    id: 'sequence',
    title: 'sequence: HTML in a message',
    text: ['sequenceDiagram', '  Alice->>Bob: <b>bold</b> message'].join('\n'),
    intended: {
      reason:
        "v12 draws sequence text as SVG and shows `<b>bold</b>` as written. v13's plugin draws " +
        'every label core lays out as HTML, so the message is bold and the participant names are ' +
        'HTML labels too.',
      ref: 'D697',
    },
  },
];
