/**
 * The syntax pages this suite tests (test plan mermaid-js/mermaid#9239, chapter 8), by the
 * file name of the page in `packages/docs/syntax/`: the pages assigned for review. The list
 * grows as pages are assigned.
 * `DOCS_PAGES=flowchart,gantt` limits a run to some of them.
 */
export const DIAGRAM_PAGES = [
  'flowchart',
  'gantt',
  'gitgraph',
  'grid-layout',
  'ishikawa',
  'json',
  'kanban',
  'mindmap',
  'packet',
  'pie',
  'quadrantChart',
] as const;

/** The pages of this run: `DIAGRAM_PAGES`, or those `DOCS_PAGES` names. */
export function selectedPages(env: string | undefined = process.env.DOCS_PAGES): string[] {
  const wanted = env
    ?.split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!wanted?.length) return [...DIAGRAM_PAGES];
  const unknown = wanted.filter((p) => !(DIAGRAM_PAGES as readonly string[]).includes(p));
  if (unknown.length > 0)
    throw new Error(`DOCS_PAGES names pages this suite does not test: ${unknown.join(', ')}`);
  return wanted;
}
