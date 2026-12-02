import { select } from 'd3';
import { describe, expect, it } from 'vitest';
import type { SVG } from '../diagram-api/types.js';
import { refreshSvgBBox } from './refreshSvgBBox.js';

const asSvg = (element: SVGSVGElement) => select(element) as unknown as SVG;

describe('refreshSvgBBox', () => {
  it('re-inserts the svg at the same position in the same parent', () => {
    const parent = document.createElement('div');
    const before = document.createElement('span');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const after = document.createElement('span');
    parent.append(before, svg, after);

    const observer = new MutationObserver(() => undefined);
    observer.observe(parent, { childList: true });

    refreshSvgBBox(asSvg(svg));

    const records = observer.takeRecords();
    observer.disconnect();
    const removedNodes = records.flatMap((record) => [...record.removedNodes]);
    const addedNodes = records.flatMap((record) => [...record.addedNodes]);

    expect(removedNodes).toEqual([svg]);
    expect(addedNodes).toEqual([svg]);
    expect(svg.parentNode).toBe(parent);
    expect([...parent.children]).toEqual([before, svg, after]);
  });

  it('keeps the svg as the last child when it has no next sibling', () => {
    const parent = document.createElement('div');
    const first = document.createElement('span');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    parent.append(first, svg);

    refreshSvgBBox(asSvg(svg));

    expect([...parent.children]).toEqual([first, svg]);
  });

  it('does nothing when the svg has no parent', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');

    expect(() => refreshSvgBBox(asSvg(svg))).not.toThrow();
    expect(svg.parentNode).toBeNull();
  });
});
