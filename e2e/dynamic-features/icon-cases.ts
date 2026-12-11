/**
 * Icons of mermaid-js/mermaid-v13#1636, section 3: "Icons, math (KaTeX), HTML labels", the icons
 * part. Both pages register the same small icon packs with `mermaid.registerIconPacks` (v12's
 * API, and v13's with `@mermaid-js/plugin-icons`), from the JSON here: nothing is fetched. Each
 * icon is one path with its own `d`, so the spec can find where each version drew it, and how
 * large (`icons.spec.ts`).
 */
import type { Intended } from './cases.ts';

/** An Iconify JSON icon set, as `registerIconPacks` takes it. */
export interface IconPack {
  readonly prefix: string;
  readonly width: number;
  readonly height: number;
  readonly icons: Readonly<Record<string, { readonly body: string }>>;
}

/** The `d` of each icon's path, by `prefix:name`: how the spec recognises a drawn icon. */
export const MARKERS: Readonly<Record<string, string>> = {
  'test:box': 'M2 2h20v20H2z',
  'test:tri': 'M12 2L22 22H2z',
  'test:evil': 'M4 4h16v16H4z',
  'fa:car': 'M3 12h18v6H3z',
  'lazy:box': 'M6 6h12v12H6z',
};

const path = (name: string) => `<path d="${MARKERS[name]}" fill="currentColor"/>`;

/** Packs registered with their icons. */
export const PACKS: readonly IconPack[] = [
  {
    prefix: 'test',
    width: 24,
    height: 24,
    icons: {
      box: { body: path('test:box') },
      tri: { body: path('test:tri') },
      evil: {
        body:
          path('test:evil') +
          '<script>window.pwned=true</script>' +
          '<image href="x" onerror="window.pwned=true"/>' +
          '<rect width="1" height="1" onload="window.pwned=true"/>',
      },
    },
  },
  { prefix: 'fa', width: 24, height: 24, icons: { car: { body: path('fa:car') } } },
];

/** A pack registered with a loader, which each version runs when a diagram first names it. */
export const LAZY_PACKS: readonly IconPack[] = [
  { prefix: 'lazy', width: 24, height: 24, icons: { box: { body: path('lazy:box') } } },
];

export interface IconCase {
  readonly id: string;
  readonly title: string;
  readonly text: string;
  readonly intended?: Intended;
}

export const ICON_CASES: readonly IconCase[] = [
  {
    id: 'flowchart-shape',
    title: 'flowchart: an icon shape, `A@{ icon: "test:box", form: "square", label: "Box" }`',
    text: [
      'flowchart LR',
      '  A@{ icon: "test:box", form: "square", label: "Box" }',
      '  A --> B',
    ].join('\n'),
  },
  {
    id: 'flowchart-shape-height',
    title: 'flowchart: an icon shape with a height, `h: 96`',
    text: ['flowchart LR', '  A@{ icon: "test:tri", h: 96, label: "Big" }', '  A --> B'].join('\n'),
  },
  {
    id: 'flowchart-label',
    title: 'flowchart: an icon in a label, `A["fa:fa-car Car"]`',
    text: ['flowchart LR', '  A["fa:fa-car Car"] --> B'].join('\n'),
  },
  {
    id: 'architecture',
    title: 'architecture: a group and a service with icons from a pack',
    text: [
      'architecture-beta',
      '  group g(test:tri)[Group]',
      '  service s(test:box)[Service] in g',
    ].join('\n'),
  },
  {
    id: 'lazy-pack',
    title: 'flowchart: an icon from a pack registered with a loader',
    text: ['flowchart LR', '  A@{ icon: "lazy:box", label: "Lazy" }', '  A --> B'].join('\n'),
  },
  {
    id: 'unknown-shape',
    title: 'flowchart: an icon shape whose icon is not in the pack',
    text: ['flowchart LR', '  A@{ icon: "test:nope", label: "Nope" }', '  A --> B'].join('\n'),
    intended: {
      reason:
        "v12 draws its stand-in, a blue square with a `?`, in the icon's place. v13 draws no " +
        'glyph and warns `ICON_NOT_RENDERED`, naming the icon (and the deprecated ' +
        '`ICON_UNAVAILABLE`).',
      ref: 'D291, D299',
    },
  },
  {
    id: 'unknown-architecture',
    title: 'architecture: a service whose icon is not in the pack',
    text: ['architecture-beta', '  service s(test:nope)[Nope]'].join('\n'),
  },
  {
    id: 'hostile-icon',
    title: 'flowchart: an icon whose body holds `<script>`, `onerror` and `onload`',
    text: ['flowchart LR', '  A@{ icon: "test:evil", label: "Evil" }', '  A --> B'].join('\n'),
  },
];
