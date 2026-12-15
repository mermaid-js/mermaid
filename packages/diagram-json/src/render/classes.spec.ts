import { assertInert } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { renderJsonForTest } from './harness.ts';

/**
 * Classes and styles (#1525, D793, D795): a path to an object or an array styles its box (its
 * fill, its border, the header's rule and the port rings in it); a path to a scalar or an empty
 * value styles its row. Through the package's render harness, with literal colours.
 */
const BODY = [
  '{',
  '  "fruits": [',
  '    { "name": "Apple", "details": { "type": "Pome" } },',
  '    { "name": "Banana", "details": { "type": "Berry" }, "tags": [] }',
  '  ],',
  '  "address": { "city": "New York", "state": "NY" }',
  '}',
].join('\n');

/** The literal colours of redux-color, the theme the type was drawn for (D795). */
const LITERAL = { cssVariables: false, config: { theme: 'redux-color' } } as const;
const HOT = 'classDef hot fill:#fff5ad,stroke:#ca8a04';

const render = (statements: string, after = '') =>
  renderJsonForTest(`---\ntitle: Fruits\n---\njson\n${statements}\n${BODY}\n${after}`, LITERAL);

/** The markup of the box `id`: from its group to the next box's. */
function box(svg: string, id: string): string {
  const start = svg.indexOf(`<g class="json-box" data-id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const next = svg.indexOf('<g class="json-box" ', start + 1);
  return svg.slice(start, next < 0 ? undefined : next);
}

/** The markup of the row `id` inside `markup`. */
function row(markup: string, id: string): string {
  const start = markup.indexOf(`<g class="json-row" data-id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  const next = markup.indexOf('<g class="json-row" ', start + 1);
  return markup.slice(start, next < 0 ? undefined : next);
}

const attr = (markup: string, cls: string, name: string): string[] =>
  [...markup.matchAll(new RegExp(`<\\w+ class="${cls}"[^>]*?\\s${name}="([^"]*)"`, 'g'))].map(
    (m) => m[1]!
  );

describe('a class on an object or array path styles its box (#1525)', () => {
  it('sets the fill, the border, the header rule and the port rings', async () => {
    const plain = await render('');
    const { svg, warnings } = await render(HOT, 'class fruits[1] hot');
    expect(warnings).toEqual([]);
    const hot = box(svg, 'fruits[1]');
    expect(attr(hot, 'json-box-outline', 'fill')).toEqual(['#fff5ad']);
    expect(attr(hot, 'json-box-outline', 'stroke')).toEqual(['#ca8a04']);
    expect(attr(hot, 'json-header-rule', 'stroke')).toEqual(['#ca8a04']);
    expect(attr(hot, 'json-port', 'stroke')).toEqual(['#ca8a04']);
    // The header band keeps its depth's fill.
    expect(attr(hot, 'json-header-bkg', 'fill')).toEqual(
      attr(box(plain.svg, 'fruits[1]'), 'json-header-bkg', 'fill')
    );
    // Nothing else changes: not the other boxes, and not the summary row in the parent.
    for (const id of ['$', 'fruits[0]', 'fruits[0].details', 'fruits[1].details', 'address']) {
      expect(box(svg, id)).toBe(box(plain.svg, id));
    }
    assertInert(svg);
  });

  it('style sets one box; it wins over the box’s classes', async () => {
    const { svg } = await render(HOT, 'class address hot\nstyle address stroke:#ff0000');
    const address = box(svg, 'address');
    expect(attr(address, 'json-box-outline', 'fill')).toEqual(['#fff5ad']);
    expect(attr(address, 'json-box-outline', 'stroke')).toEqual(['#ff0000']);
  });
});

describe('a class on a scalar or empty path styles its row (#1525)', () => {
  it('draws the row’s band and leaves the box alone', async () => {
    const plain = await render('');
    const { svg, warnings } = await render(HOT, 'class address.city,fruits[1].tags hot');
    expect(warnings).toEqual([]);
    const address = box(svg, 'address');
    const city = row(address, 'address.city');
    expect(attr(city, 'json-row-bkg', 'fill')).toEqual(['#fff5ad']);
    expect(attr(city, 'json-row-bkg', 'stroke')).toEqual(['#ca8a04']);
    expect(attr(row(box(svg, 'fruits[1]'), 'fruits[1].tags'), 'json-row-bkg', 'fill')).toEqual([
      '#fff5ad',
    ]);
    expect(row(address, 'address.state')).toBe(row(box(plain.svg, 'address'), 'address.state'));
    expect(attr(address, 'json-box-outline', 'fill')).toEqual(
      attr(box(plain.svg, 'address'), 'json-box-outline', 'fill')
    );
    // The band is over the rule above it, so its whole ring shows, and under the row's text.
    expect(city.indexOf('json-row-separator')).toBeLessThan(city.indexOf('json-row-bkg'));
    expect(city.indexOf('json-row-bkg')).toBeLessThan(city.indexOf('json-key'));
  });

  it('a text colour colours the row’s key and value', async () => {
    const { svg } = await render('style address.city color:#123456');
    const city = row(box(svg, 'address'), 'address.city');
    expect(attr(city, 'json-key', 'fill')).toEqual(['#123456']);
    expect(attr(city, 'json-value json-string', 'fill')).toEqual(['#123456']);
    expect(attr(city, 'json-row-bkg', 'fill')).toEqual([]);
  });

  it('a path to an array that fans out styles its row, which has no box', async () => {
    const { svg } = await render(HOT, 'class fruits hot');
    expect(attr(row(box(svg, '$'), 'fruits'), 'json-row-bkg', 'fill')).toEqual(['#fff5ad']);
  });
});

describe('what classes leave alone (#1525)', () => {
  it('an unknown path is JSON_PATH_UNKNOWN and changes nothing', async () => {
    const plain = await render('');
    const r = await render(HOT, 'class nope,fruits[9] hot\nstyle address.zip fill:#f00');
    expect(r.model.warnings.map((d) => d.code)).toEqual([
      'JSON_PATH_UNKNOWN',
      'JSON_PATH_UNKNOWN',
      'JSON_PATH_UNKNOWN',
    ]);
    expect(r.svg).toBe(plain.svg);
  });

  it('an unsafe value is dropped with a warning and never reaches the SVG', async () => {
    const r = await render('style address fill:url(javascript:alert(1)),stroke:#00ff00');
    expect(r.warnings.map((d) => d.code)).toContain('STYLE_VALUE_DROPPED');
    expect(r.svg).not.toContain('javascript');
    expect(attr(box(r.svg, 'address'), 'json-box-outline', 'stroke')).toEqual(['#00ff00']);
    assertInert(r.svg);
  });
});

describe('repeated keys and the key `$` (#1525)', () => {
  it('a path under a repeated key styles only the first one’s value', async () => {
    const r = await renderJsonForTest(
      'json\n{ "d": { "k": 1 }, "d": { "k": 2, "z": 3 } }\nstyle d.k fill:#00ff00\n',
      LITERAL
    );
    expect(attr(row(box(r.svg, 'd'), 'd.k'), 'json-row-bkg', 'fill')).toEqual(['#00ff00']);
    expect(r.svg.match(/json-row-bkg/g)).toHaveLength(1);
  });
});

describe('classDef default and the port dot (#1525, D830, D845)', () => {
  it('`classDef default` styles every box and no row', async () => {
    const plain = await render('');
    const { svg } = await render('classDef default fill:#eeeeee,stroke:#333333');
    for (const id of ['$', 'fruits[0]', 'fruits[1].details', 'address']) {
      expect(attr(box(svg, id), 'json-box-outline', 'fill'), id).toEqual(['#eeeeee']);
      expect(attr(box(svg, id), 'json-box-outline', 'stroke'), id).toEqual(['#333333']);
    }
    expect(svg).not.toContain('json-row-bkg');
    // A class on a box and a box's own style are over `default`.
    const hot = await render(`classDef default fill:#eeeeee\n${HOT}`, 'class fruits[1] hot');
    expect(attr(box(hot.svg, 'fruits[1]'), 'json-box-outline', 'fill')).toEqual(['#fff5ad']);
    expect(attr(box(hot.svg, 'fruits[0]'), 'json-box-outline', 'fill')).toEqual(['#eeeeee']);
    // A class on a row still draws its band; without `default` nothing changes.
    const row1 = await render(`classDef default fill:#eeeeee\n${HOT}`, 'class address.city hot');
    expect(attr(row(box(row1.svg, 'address'), 'address.city'), 'json-row-bkg', 'fill')).toEqual([
      '#fff5ad',
    ]);
    expect((await render(HOT)).svg).toBe(plain.svg);
  });

  it('a classed box’s port dots keep the box colour; their ring takes the class stroke', async () => {
    const plain = await render('');
    const { svg } = await render(HOT, 'class fruits[1] hot');
    const ports = attr(box(svg, 'fruits[1]'), 'json-port', 'fill');
    expect(ports.length).toBeGreaterThan(0);
    expect(new Set(ports)).toEqual(new Set(attr(box(plain.svg, 'fruits[1]'), 'json-port', 'fill')));
    expect(ports).not.toContain('#fff5ad');
    expect(new Set(attr(box(svg, 'fruits[1]'), 'json-port', 'stroke'))).toEqual(
      new Set(['#ca8a04'])
    );
  });
});
