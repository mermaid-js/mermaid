import type { CompletionItem, DocumentView, ProbeResult } from '@mermaid-js/core/parser-kit';
import { bowtieDocs } from '../generated/docs.ts';
import type { BowtieDocument } from '../parser/ast.ts';
import { KEYWORDS, T } from '../parser/tokens.ts';

const WORDS: Readonly<Record<string, number>> = {
  ...KEYWORDS,
  title: T.Title,
  'accTitle:': T.AccTitle,
  'accDescr:': T.AccDescr,
  '-->': T.Arrow,
};

export function bowtieCompletions(
  probe: ProbeResult,
  doc: DocumentView<BowtieDocument>
): CompletionItem[] {
  if (['comment', 'directive', 'frontMatter', 'text'].includes(probe.mode)) return [];
  const prefix = doc.text.slice(probe.prefix.start, probe.prefix.end);
  const items: CompletionItem[] = [];
  for (const [label, kind] of Object.entries(WORDS)) {
    if (!probe.expected.includes(kind) || !label.startsWith(prefix)) continue;
    items.push({
      label,
      kind: kind === T.Arrow ? 'operator' : 'keyword',
      insertText: `${label} `,
      range: probe.prefix,
      documentation: bowtieDocs[kind] ?? label,
    });
  }
  if (probe.expected.includes(T.Id)) {
    for (const symbol of doc.result.symbols) {
      if (symbol.role !== 'def' || !symbol.name.startsWith(prefix)) continue;
      items.push({
        label: symbol.name,
        kind: 'node',
        insertText: symbol.name,
        range: probe.prefix,
      });
    }
  }
  return items;
}
