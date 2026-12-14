import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from 'mermaid';
import { expect, it } from 'vitest';
import { icons } from './index.ts';

it('draws a reserved ZenUML icon only on an opted-in API with a registered host pack', async () => {
  const mermaid = createMermaid();
  await mermaid.registerExternalDiagrams([icons]);
  mermaid.registerIconPacks([
    {
      name: 'zenuml',
      icons: {
        prefix: 'zenuml',
        width: 24,
        height: 24,
        icons: { ec2: { body: '<path fill="#123456" d="M0 0H24V24H0Z"/>' } },
      },
    },
  ]);
  const source = 'zenuml\n@EC2 Host\nHost.run()';
  const normal = await mermaid.render('normal', source);
  const optedIn = await mermaid.render('opted-in', source, {
    config: { zenuml: { hostIcons: true } },
  });
  expect(normal.svg).not.toContain('#123456');
  expect(optedIn.svg).toContain('#123456');
  const viewBox = /viewBox="[^"]+"/u;
  expect(viewBox.exec(normal.svg)?.[0]).toBe(viewBox.exec(optedIn.svg)?.[0]);
  expect(optedIn.warnings).toEqual([]);
  assertInert(optedIn.svg);
});

it('keeps gradient paint behind both ZenUML opt-ins and leaves other diagrams byte-identical', async () => {
  const mermaid = createMermaid();
  await mermaid.registerExternalDiagrams([icons]);
  mermaid.registerIconPacks([
    {
      name: 'zenuml',
      icons: {
        prefix: 'zenuml',
        width: 18,
        height: 18,
        icons: {
          ec2: {
            body:
              '<defs><linearGradient id="paint" x1="0" y1="2" x2="4" y2="10" gradientUnits="userSpaceOnUse">' +
              '<stop offset="0" stop-color="red"/><stop offset="0.5" stop-color="blue"/>' +
              '<stop offset="1" stop-color="green"/></linearGradient></defs>' +
              '<path fill="url(#paint)" d="M0 0H18V18H0Z"/>',
          },
        },
      },
    },
  ]);
  const source = 'zenuml\n@EC2 Host\nHost.run()';
  const enabled = { config: { zenuml: { hostIcons: true, hostIconGradients: true } } };
  const defaults = await mermaid.render('default', source);
  const dormant = await mermaid.render('default', source, {
    config: { zenuml: { hostIconGradients: true } },
  });
  expect(dormant.svg).toBe(defaults.svg);
  const fallback = await mermaid.render('host', source, {
    config: { zenuml: { hostIcons: true } },
  });
  expect(fallback.svg).not.toContain('<linearGradient');
  expect(fallback.warnings.map((w) => w.code)).toEqual(['ICON_SIMPLIFIED']);
  const painted = await mermaid.render('host', source, enabled);
  expect(painted.warnings).toEqual([]);
  expect(painted.svg).toContain('scale(1.3333333333333333)');
  expect(painted.svg).toContain('fill="url(#host-ig-');
  assertInert(painted.svg, { scope: 'host' });
  for (const existing of ['flowchart LR\nA-->B', 'sequenceDiagram\nA->>B: Hello']) {
    const a = await mermaid.render('existing', existing);
    const b = await mermaid.render('existing', existing, enabled);
    expect(b.svg).toBe(a.svg);
  }
});
