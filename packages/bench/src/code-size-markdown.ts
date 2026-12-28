/** Markdown of the size report (#814): lines by category and package, gzip bytes per diagram. */
import type { CategoryId } from './code-categories.ts';
import { CATEGORIES } from './code-categories.ts';
import type { ChunkSizes, CodeSizeReport, LineCounts } from './code-size.ts';
import { UNCLASSIFIED } from './code-size.ts';
import { dash, row, rule } from './md.ts';
import type { TierSizes } from './tier-sizes.ts';

/**
 * Spec #813's table order, then unmatched files (counted in the published total) and `tooling`
 * (left out of it).
 */
const ORDER: readonly string[] = [
  'parsing',
  'render',
  'editor',
  'test',
  'generated',
  'swimlane',
  'api',
  'shared-layout',
  'ascii',
  'theme-config',
  'plugins',
  'examples',
  UNCLASSIFIED,
  'tooling',
] satisfies readonly (CategoryId | typeof UNCLASSIFIED)[];

const n = (v: number) => v.toLocaleString('en-US');
const category = (id: string) => CATEGORIES.find((c) => c.id === id);
const label = (id: string) => category(id)?.label ?? 'Matched by no category';
const short = (id: string) => category(id)?.short ?? 'Unclassified';
const present = (byCategory: Record<string, number>) =>
  ORDER.filter((id) => (byCategory[id] ?? 0) > 0);

function categoryLines(lines: LineCounts): string[] {
  const published = present(lines.byCategory).filter((id) => id !== 'tooling');
  const share = (v: number) => `${((v / lines.total) * 100).toFixed(1)}%`;
  const tooling = lines.byCategory.tooling ?? 0;
  return [
    row(['Category', 'Lines', 'Share']),
    rule(3),
    ...published.map((id) => {
      const v = lines.byCategory[id]!;
      return row([label(id), n(v), share(v)]);
    }),
    row(['**Published packages**', `**${n(lines.total)}**`, '100%']),
    ...(tooling > 0 ? [row([label('tooling'), n(tooling), ''])] : []),
  ];
}

function packageLines(lines: LineCounts): string[] {
  const cols = present(lines.byCategory);
  return [
    row(['Package', 'Total', ...cols.map(short)]),
    rule(cols.length + 2),
    ...lines.packages.map((p) =>
      row([p.pkg, n(p.total), ...cols.map((c) => (p.byCategory[c] ? n(p.byCategory[c]) : dash))])
    ),
  ];
}

/** A row with a first cell, one figure and three empty columns. */
const summaryRow = (name: string, figure: string) => row([name, figure, '', '', '']);

function byteLines(chunks: ChunkSizes): string[] {
  return [
    row(['Diagram', 'Chunk', 'Static closure', 'Default layout', 'Render']),
    rule(5),
    summaryRow('core', n(chunks.core)),
    summaryRow('core + flowchart (loaded)', n(chunks.loaded)),
    ...chunks.diagrams.map((d) =>
      row([
        d.pkg.replace(/^diagram-/, ''),
        n(d.chunk),
        n(d.closure),
        d.layout ? `${d.layout.engine} ${n(d.layout.bytes)}` : dash,
        n(d.closure + (d.layout?.bytes ?? 0)),
      ])
    ),
    summaryRow('all files', `${n(chunks.total)} (${chunks.files} files)`),
  ];
}

const BYTES_NOTE = [
  'Gzip-9 bytes of the production build of the core entry, each file gzipped on its own.',
  'Below the two core rows, every figure is what a type loads beyond core.',
  '"Static closure" is the chunk and the chunks it imports statically.',
  '"Default layout" is the lazy chunk of the engine the plugin names as `layoutEngine.default`, which the registry loads for every render of the type; "render" is the sum of the two.',
].join(' ');

function tierLines(tiers: TierSizes): string[] {
  return [
    row(['Package', 'Entry closure (gzip B)', 'Lazy engine (gzip B)']),
    rule(3),
    row(['`@mermaid-js/mermaid-base`', n(tiers.mermaidBase), dash]),
    row(['`mermaid` (core)', n(tiers.mermaidCore), dash]),
    row(['`@mermaid-js/mermaid-max` (entry)', n(tiers.mermaidMaxEntry), dash]),
    ...tiers.layouts.map((l) => row([`\`@mermaid-js/${l.pkg}\``, n(l.entry), n(l.engine)])),
  ];
}

const TIERS_NOTE =
  'Gzip-9 bytes of each tier entry static closure (what loads before any diagram; max CDN folder is not measured) and each standalone layout package with `@mermaid-js/core` external.';

/** The size report as markdown lines, under a `##` heading. */
export function codeSizeLines(report: CodeSizeReport): string[] {
  const { lines } = report;
  const out = [
    '## Code size',
    '',
    'Lines are non-blank, non-comment lines of the non-spec `.ts` files under `packages/*/src` (spec #813). The published total leaves out the private packages.',
    '',
    ...categoryLines(lines),
    '',
  ];
  if (lines.unclassified.length > 0)
    out.push(
      `Matched by no category: ${lines.unclassified.map((p) => `\`${p}\``).join(', ')}.`,
      ''
    );
  out.push('### Lines by package', '', ...packageLines(lines), '');
  if (report.tiers) {
    out.push(
      '### Distribution tiers and layout packages',
      '',
      TIERS_NOTE,
      '',
      ...tierLines(report.tiers),
      ''
    );
  }
  if (report.chunks) {
    out.push('### Gzip bytes per diagram', '', BYTES_NOTE, '', ...byteLines(report.chunks), '');
  }
  return out;
}
