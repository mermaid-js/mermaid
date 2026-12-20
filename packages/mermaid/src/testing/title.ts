import { svgTextContent } from '@mermaid-js/core/svg/testing';
import type { createMermaid } from '../index.ts';

export async function captureTitle(
  api: ReturnType<typeof createMermaid>,
  cls: string
): Promise<() => string | undefined> {
  let title: string | undefined;
  await api.registerPlugins([
    {
      id: 'capture-title',
      postRender(tree) {
        const [node] = tree.find({ tag: 'text', class: cls });
        title = node === undefined ? undefined : svgTextContent(tree, node);
      },
    },
  ]);
  return () => title;
}
