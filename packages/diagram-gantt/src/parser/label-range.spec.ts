/**
 * Label ranges (D944): a section's title and a task's text are drawn and referred to nowhere
 * else, so each is its node's label. The title, settings and clicks draw no element of their own.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseGantt } from './index.ts';

const SRC = [
  'gantt',
  '  title A plan',
  '  dateFormat YYYY-MM-DD',
  '  section Design phase  ',
  '  Sketch the idea   :a1, 2024-01-01, 3d',
  '  "Quoted task" :after a1, 2d',
  '  section `Build`',
  '  Ship it:2d',
  '  Too many :x, 2024-01-01, 1d, 2d',
  '  click a1 href "https://example.com"',
  '',
].join('\n');

function labels(src: string): [string, string | undefined][] {
  const { ast } = parseGantt(src);
  const nodes: AstNode[] = ast.children;
  return nodes.map((n) => [n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end)]);
}

describe('gantt label ranges (D944)', () => {
  it('gives sections and tasks their labels, nothing else', () => {
    expect(labels(SRC)).toEqual([
      ['st:1', undefined],
      ['st:2', undefined],
      ['st:3', undefined],
      ['s:Design phase', 'Design phase'],
      ['t:a1', 'Sketch the idea'],
      ['t:task1', 'Quoted task'],
      ['s:`Build`', 'Build'],
      ['t:task2', 'Ship it'],
      ['st:4', 'Too many'],
      ['click:1', undefined],
    ]);
  });

  it('leaves a blank section title without one', () => {
    expect(labels('gantt\nsection  \nA :1d\n')[1]).toEqual(['s:', undefined]);
  });
});
