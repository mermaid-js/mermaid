import { assertInert, streamWriter } from '@mermaid-js/core/svg';
import { expect, it } from 'vitest';
import { convertBody } from './body.ts';

const start =
  '<linearGradient id="local" x1="0" y1="1" x2="2" y2="3" gradientUnits="userSpaceOnUse">';
const stops =
  '<stop offset="0" stop-color="#fff"/><stop offset="0.5" stop-color="#123456"/><stop offset="1" stop-color="#000"/>';
const definition = start + stops + '</linearGradient>';
const shape = '<path fill="url(#local)" stroke="url(#local)" d="M0 0H5V5Z"/>';
const draw = (body: string) => {
  const writer = streamWriter({ idPrefix: () => 'test' });
  writer.open('svg');
  const converted = convertBody(body, (g) => writer.linearGradient(g));
  for (const node of converted.nodes) writer.leaf(node.tag, node.attrs);
  writer.close();
  const svg = writer.finish();
  assertInert(svg, { scope: 'test' });
  return { converted, svg };
};

it('only preserves local gradients when requested and resolves forward references', () => {
  const body = shape + `<defs>${definition}</defs>`;
  expect(convertBody(body)).toMatchObject({
    simplified: true,
    nodes: [{ attrs: { fill: 'currentColor' } }],
  });
  const { converted, svg } = draw(body);
  expect(converted.simplified).toBe(false);
  expect(svg).toMatch(/fill="url\(#test-ig-[a-z0-9]+\)"/u);
  expect(svg).not.toContain('url(#local)');
  expect(svg.match(/<linearGradient /gu)).toHaveLength(1);
});

it.each([
  `<defs>${definition}${definition}</defs>`,
  `<defs>${definition.replace('id="local"', 'id="local" href="#other"')}</defs>`,
  `<defs>${definition.replace('id="local"', 'id="local" id="duplicate"')}</defs>`,
  `<defs>${definition.replace('x2="2"', 'x2="1e999"')}</defs>`,
  `<defs>${definition.replace('offset="0.5"', 'offset="2"')}</defs>`,
  `<defs>${start}<stop offset="0" style="stop-color:red"/>${stops}</linearGradient></defs>`,
  `<defs>${start}<script>alert(1)</script>${stops}</linearGradient></defs>`,
  `<defs>${start}${stops}</defs>`,
  `<defs>${start}${stops}${'<stop offset="1" stop-color="#000"/>'.repeat(16)}</linearGradient></defs>`,
])('uses the previous safe fallback for an unsupported definition (%s)', (defs) => {
  const { converted, svg } = draw(defs + shape);
  expect(converted.simplified).toBe(true);
  expect(svg).toContain('fill="currentColor"');
  expect(svg).not.toMatch(/<defs|<script|href|style=|url\(/u);
});

it('refuses external, undeclared and CSS paint references while keeping a local attribute', () => {
  const body =
    `<defs>${definition}</defs>` +
    '<path fill="url(#local)" stroke="url(https://example.test/red)" d="M0 0"/>' +
    '<path fill="url(#missing)" style="stroke:url(#local)" d="M1 1"/>';
  const { converted, svg } = draw(body);
  expect(converted.simplified).toBe(true);
  expect(svg).toMatch(/fill="url\(#test-ig-[a-z0-9]+\)" stroke="currentColor"/u);
  expect(converted.nodes[1]?.attrs).toMatchObject({ fill: 'currentColor', stroke: 'currentColor' });
  expect(svg).not.toMatch(/example\.test|url\(#(?:local|missing)/u);
});
