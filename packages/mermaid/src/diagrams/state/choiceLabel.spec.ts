import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mermaidAPI } from '../../mermaidAPI.js';

const originalTextLength = Object.getOwnPropertyDescriptor(
  SVGElement.prototype,
  'getComputedTextLength'
);
const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');

beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value(this: SVGElement) {
      return (this.textContent?.length ?? 0) * 8;
    },
  });
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height: 20 }),
  });
});

afterAll(() => {
  if (originalTextLength) {
    Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', originalTextLength);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getComputedTextLength');
  }
  if (originalGetBBox) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', originalGetBBox);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
});

describe('state choice labels', () => {
  it.each([true, false])('renders the label once with htmlLabels=%s', async (htmlLabels) => {
    mermaidAPI.initialize({ layout: 'dagre', htmlLabels });
    const { svg } = await mermaidAPI.render(
      'choice-label-test',
      `stateDiagram-v2
        state "Some::call()" as one <<choice>>
        state "Other::call()" as two
        one --> two`
    );
    const container = document.createElement('div');
    container.innerHTML = svg;
    const nodes = [...container.querySelectorAll('g.node')];

    expect(nodes).toHaveLength(2);
    expect(nodes.map((node) => node.textContent)).toEqual(['Some::call()', 'Other::call()']);
    expect(container.querySelectorAll('.edgePaths path')).toHaveLength(1);
  });
});
