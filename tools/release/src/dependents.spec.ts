import { describe, expect, it } from 'vitest';
import { withDependents } from './dependents.ts';

describe('dependents', () => {
  it('a bump re-releases every package that depends on it, through dependencies and peers', () => {
    const set = withDependents(
      [
        { name: 'core' },
        { name: 'flowchart', peerDependencies: { core: 'workspace:*' } },
        {
          name: 'mermaid',
          dependencies: { core: 'workspace:*', flowchart: 'workspace:*' },
        },
        { name: 'bundler', peerDependencies: { mermaid: 'workspace:*' } },
        { name: 'tool', devDependencies: { flowchart: 'workspace:*' } },
      ],
      'flowchart'
    );
    expect(set).toEqual(['bundler', 'flowchart', 'mermaid']);
  });
});
