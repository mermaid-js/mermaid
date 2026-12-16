// The markdown strings of a requirement diagram (#1368). The parser drops a quoted text's
// quotes, as v12 did, so a markdown string `"`…`"` reaches the model as `` `…` ``; the model
// marks it (`RequirementBox.markdown`) for the label handler, which reads it as markdown. Also
// a box's label range, which leaves those quotes and backticks out (D944).
import { labelRangeIn } from '@mermaid-js/core/parser-kit';
import type { MarkdownField } from '../model.ts';
import type { ElementDefNode, RequirementDefNode, RequirementText } from './ast.ts';

// A quoted text whose whole is one pair of backticks with none inside.
const RE_MARKDOWN_STRING = /^`[^`]*`$/;

/** Whether a name or value was written as a markdown string. */
export const markdownString = (t: RequirementText): boolean =>
  t.quoted && RE_MARKDOWN_STRING.test(t.text);

/** A box's `markdown` mark: its name first, then its fields; nothing when no text is one. */
export function markdownOf(
  name: RequirementText,
  body: { readonly markdown: readonly MarkdownField[] } | undefined
): { markdown?: MarkdownField[] } {
  const markdown: MarkdownField[] = markdownString(name) ? ['name'] : [];
  markdown.push(...(body?.markdown ?? []));
  return markdown.length > 0 ? { markdown } : {};
}

/**
 * A box's `labelRange` (D944). Its name is referred to by relations, so retyping it would rename
 * the box: the label is its first `text:` value, the prose the box draws, without quotes or a
 * markdown string's backticks. An element has no `text:` and so no label.
 */
export function labelBox(src: string, node: RequirementDefNode | ElementDefNode): void {
  const text = node.fields.find((f) => f.key === 'text');
  if (text) node.labelRange = labelRangeIn(src, text.valueRange);
}
