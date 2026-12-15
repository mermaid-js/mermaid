import { expect } from 'vitest';
import { preprocess } from '@mermaid-js/core/preprocess';
import type { MindmapLayout, MindmapModel } from '@mermaid-js/diagram-mindmap/testing';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

textFixtureProperties('mindmap', (source, result, charset, capture, prepared) => {
  const { nodes } = prepared.parse.model as MindmapModel;
  const { mindmap } = capture.layout as MindmapLayout;
  const rows = result.text ? result.text.split('\n') : [];
  const bodyHeight = mindmap.nodes.reduce(
    (height, n) => height + Math.max(1, n.label.lines.length),
    0
  );
  let y = rows.length - bodyHeight;
  const title = preprocess(source).frontMatter?.title;
  expect(
    rows.slice(0, y).map((line) => line.trim()),
    source
  ).toEqual(title ? [title] : []);
  const branch =
    charset === 'ascii' ? /^(?:\| {3}| {4})*([|`]--)(?: |$)/u : /^(?:│ {3}| {4})*([├└]──)(?: |$)/u;
  const parents: number[] = [];
  for (const [i, node] of nodes.entries()) {
    const { label } = mindmap.nodes[i]!;
    const match = branch.exec(rows[y]!);
    const depth = match ? Math.ceil(match[0].length / 4) : 0;
    expect(parents[depth - 1], source).toBe(node.parent);
    parents[depth] = i;
    for (let j = 0; j < Math.max(1, label.lines.length); j++) {
      const shown = (label.lines[j] ?? []).map((run) => run.text).join('');
      const text = charset === 'ascii' && label.left ? shown.replace(/^(\s*)[•◦]/u, '$1-') : shown;
      expect(rows[y++]!.slice(depth * 4), source).toBe(
        (' '.repeat(label.indents[j] ?? 0) + text).trimEnd()
      );
    }
  }
});
