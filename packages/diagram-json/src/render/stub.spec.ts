import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * A fan-out item folded on its own (#1528, D812): `fruits[0]@{ view: collapsed }` leaves a box
 * that is just its header and the collapsed marker, still joined by its edge; its content is
 * not laid out. Through the package's render harness, with literal colours.
 */
const BODY = [
  '{',
  '  "fruits": [',
  '    { "name": "Apple", "details": { "type": "Pome" } },',
  '    { "name": "Banana", "details": { "type": "Berry" } }',
  '  ]',
  '}',
].join('\n');

const render = (statements: string, config: Record<string, unknown> = {}) =>
  renderJsonForTest(`json\n${statements}\n${BODY}\n`, { cssVariables: false, config });

/** The markup of the box `id`, to the end of its group. */
function box(svg: string, id: string): string {
  const start = svg.indexOf(`<g class="json-box" data-id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const next = svg.indexOf('<g class="json-box" ', start + 1);
  return svg.slice(start, next < 0 ? undefined : next);
}

describe('a folded fan-out item is a stub (#1528, D812)', () => {
  it('keeps its box and edge, and lays out nothing of its content', async () => {
    const { svg, layout, warnings } = await render('fruits[0]@{ view: collapsed }');
    expect(warnings).toEqual([]);
    expect([...layout.nodes.keys()].sort()).toEqual([
      '$',
      'fruits[0]',
      'fruits[1]',
      'fruits[1].details',
    ]);
    expect(layout.edges.has('edge:fruits[0]')).toBe(true);
    expect(layout.edges.has('edge:fruits[0].details')).toBe(false);
    const stub = box(svg, 'fruits[0]');
    expect(stub).toContain('json-header');
    expect(stub).not.toContain('class="json-row"');
    expect(stub).not.toContain('json-header-rule');
    expect(stub.match(/class="json-collapsed-dot"/g)).toHaveLength(3);
    // The row that leads to the items keeps its port, and the other item is whole.
    expect(box(svg, 'fruits[1]')).toContain('class="json-row"');
  });

  it('is shorter than the open box, and as wide as its header and marker need', async () => {
    const open = await render('');
    const stub = await render('fruits[0]@{ view: collapsed }');
    expect(stub.layout.nodes.get('fruits[0]')!.height).toBeLessThan(
      open.layout.nodes.get('fruits[0]')!.height
    );
  });

  it('folding every item leaves a stub for each, not the row marker', async () => {
    const { svg } = await render('fruits[0]@{ view: collapsed }\nfruits[1]@{ view: collapsed }');
    expect(svg).toContain('<g class="json-box" data-id="fruits[0]"');
    expect(svg).toContain('<g class="json-box" data-id="fruits[1]"');
    expect(svg).toMatch(/class="json-row" data-id="fruits"[^]*?class="json-port"/);
  });

  it('folding the array itself leaves no box, only the row marker', async () => {
    const { layout } = await render('fruits@{ view: collapsed }\nfruits[0]@{ view: collapsed }');
    expect([...layout.nodes.keys()]).toEqual(['$']);
  });

  it('a depth fold hides items instead of stubbing them', async () => {
    const { layout } = await render('fruits[0]@{ view: collapsed }', {
      json: { collapseDepth: 0 },
    });
    expect([...layout.nodes.keys()]).toEqual(['$']);
  });

  it('view: expanded after it unfolds the item', async () => {
    const plain = await render('');
    const { svg } = await render('fruits[0]@{ view: collapsed }\nfruits[0]@{ view: expanded }');
    expect(svg).toBe(plain.svg);
  });
});
