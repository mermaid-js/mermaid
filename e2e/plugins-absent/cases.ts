/**
 * The rows of mermaid-js/mermaid-v13#1636, "Optional plugins: absent, and registered": each
 * v12 feature that v13 moved into a plugin, a diagram that uses it, and what the plan expects
 * without the plugin.
 */
export type PluginKey = 'handDrawn' | 'htmlLabels' | 'icons' | 'math' | 'elk';

export interface PluginCase {
  readonly id: string;
  /** The row's v12 feature, as the test plan names it. */
  readonly feature: string;
  readonly plugin: PluginKey;
  /** The npm package to register. */
  readonly pkg: string;
  readonly source: string;
  /** The warning codes the plan accepts without the plugin (exactly one warning is expected). */
  readonly codes: readonly string[];
  /**
   * Deprecated alias codes raised next to the plan's warning, which the "exactly one warning"
   * check does not count, as flowchart's `ICON_UNAVAILABLE` beside `ICON_NOT_RENDERED` (D299).
   * They must still be gone once the plugin is registered.
   */
  readonly deprecatedAliases?: readonly string[];
  /** Whether the plan says the warning names the package. */
  readonly namesPackage: boolean;
  /** What the plan says the fallback is. */
  readonly fallback: string;
  /** Text that is shown as written when the feature is absent, and not when it is drawn. */
  readonly rawText?: string;
  /** Whether the feature mounts HTML (`<foreignObject>`) when registered. */
  readonly mountsHtml?: boolean;
  /**
   * The label text that must stay readable in the fallback, as v12 shows it ("the fallback looks
   * acceptable next to v12's rendering"). Compared without whitespace, so a wrapped line counts.
   */
  readonly labels: readonly string[];
}

export const CASES: readonly PluginCase[] = [
  {
    id: 'hand-drawn',
    feature: '`look: handDrawn`',
    plugin: 'handDrawn',
    pkg: '@mermaid-js/plugin-hand-drawn',
    source: [
      '---',
      'config:',
      '  look: handDrawn',
      '---',
      'flowchart LR',
      '  A[Start] --> B{Is it ok?}',
      '  B -->|yes| C[Done]',
      '  B -->|no| D[(Retry)]',
    ].join('\n'),
    codes: ['LOOK_REMOVED'],
    namesPackage: true,
    fallback: 'normal drawing; `LOOK_REMOVED`, naming the plugin',
    labels: ['Start', 'Is it ok?', 'Done', 'Retry', 'yes', 'no'],
  },
  {
    id: 'html-labels',
    feature: '`htmlLabels: true`',
    plugin: 'htmlLabels',
    pkg: '@mermaid-js/plugin-html-labels',
    source: [
      '---',
      'config:',
      '  htmlLabels: true',
      '---',
      'flowchart LR',
      '  A["<b>Bold</b>, <i>italic</i> and <u>underlined</u>"] --> B["Line one<br/>Line two"]',
      '  B --> C["<span style=\'color:#c00\'>red</span> <code>code</code>"]',
    ].join('\n'),
    codes: ['CONFIG_REMOVED_KEY'],
    namesPackage: true,
    fallback: 'SVG text labels; `CONFIG_REMOVED_KEY` for `htmlLabels`, naming the plugin',
    labels: ['Bold, italic and underlined', 'Line one', 'Line two', 'red', 'code'],
    mountsHtml: true,
  },
  {
    id: 'icons-inline',
    feature: 'icons in a label (`fa:fa-bell`)',
    plugin: 'icons',
    pkg: '@mermaid-js/plugin-icons',
    source: ['flowchart LR', '  A[fa:fa-bell Alarm] --> B[Next]'].join('\n'),
    codes: ['ICON_NOT_RENDERED', 'ICON_PACKS_UNSUPPORTED'],
    namesPackage: false,
    fallback: 'the node without its icon; `ICON_NOT_RENDERED` (or `ICON_PACKS_UNSUPPORTED`)',
    labels: ['Alarm', 'Next'],
    rawText: 'fa:fa-bell',
  },
  {
    id: 'icons-shape',
    feature: 'icon shape (`@{ icon: … }`)',
    plugin: 'icons',
    pkg: '@mermaid-js/plugin-icons',
    source: [
      'flowchart LR',
      '  A[Start] --> B@{ icon: "fa:bell", form: "square", label: "Bell" }',
    ].join('\n'),
    codes: ['ICON_NOT_RENDERED', 'ICON_PACKS_UNSUPPORTED'],
    deprecatedAliases: ['ICON_UNAVAILABLE'],
    namesPackage: false,
    fallback: 'the node without its icon; `ICON_NOT_RENDERED` (or `ICON_PACKS_UNSUPPORTED`)',
    labels: ['Start', 'Bell'],
  },
  {
    id: 'math',
    feature: 'math (`$$…$$`, KaTeX)',
    plugin: 'math',
    pkg: '@mermaid-js/plugin-math',
    source: [
      'flowchart LR',
      '  A["$$x^2 + y^2 = r^2$$"] --> B["$$\\frac{a}{b}$$"]',
    ].join('\n'),
    codes: ['MATH_NOT_RENDERED'],
    namesPackage: false,
    fallback: 'the source text; `MATH_NOT_RENDERED`',
    labels: ['x^2 + y^2 = r^2', '\\frac{a}{b}'],
    rawText: '$$',
  },
  {
    id: 'elk',
    feature: '`layout: elk`',
    plugin: 'elk',
    pkg: '@mermaid-js/layout-elk',
    source: [
      '---',
      'config:',
      '  layout: elk',
      '---',
      'flowchart TD',
      '  A --> B & C & D',
      '  B --> E',
      '  C --> E',
      '  D --> F',
      '  E --> F',
      '  A --> F',
    ].join('\n'),
    codes: ['ELK_NOT_INSTALLED'],
    namesPackage: true,
    fallback: '`layered`; `ELK_NOT_INSTALLED`, naming the plugin',
    labels: ['A', 'B', 'C', 'D', 'E', 'F'],
  },
];
