import { describe, expect, it } from 'vitest';
import { diagramData } from '../../examples/src/index.ts';
import { expandVirtualIncludes } from './virtualIncludes.js';

describe('expandVirtualIncludes', () => {
  it('expands virtual:diagramExamples with all diagram groups from @mermaid-js/examples', () => {
    const out = expandVirtualIncludes('# All Diagram Examples\n\n<!--@include: virtual:diagramExamples -->\n');
    expect(out).not.toContain('virtual:diagramExamples');
    expect(out).toContain('```mermaid-collapsed');
    for (const group of diagramData) {
      expect(out).toContain(`## ${group.name}`);
    }
  });

  it('expands virtual:shapesTable into a GFM table of flowchart shapes', () => {
    const out = expandVirtualIncludes('<!--@include: virtual:shapesTable -->');
    expect(out).not.toContain('virtual:shapesTable');
    expect(out).toContain('| **Semantic Name**');
    expect(out).toContain('`manual-file`');
    expect(out).toContain('`paper-tape`');
  });

  it('leaves markdown without virtual includes unchanged', () => {
    const plain = '# Title\n\nSome text.\n';
    expect(expandVirtualIncludes(plain)).toBe(plain);
  });
});
