import { assertInert } from '@mermaid-js/core/svg';
import { createMermaid } from 'mermaid';
import { expect, it } from 'vitest';
import { icons } from './index.ts';

it('draws a reserved ZenUML icon only for the instance with a registered ZenUML pack', async () => {
  const mermaid = createMermaid();
  await mermaid.registerPlugins([icons]);
  const source = 'zenuml\n@EC2 Host\nHost.run()';
  const normal = await mermaid.render('normal', source);
  expect(normal.svg).not.toContain('zenuml-participant-icon');
  expect(normal.warnings).toEqual([]);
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
  const optedIn = await mermaid.render('opted-in', source);
  const mirrored = await mermaid.render('mirrored', source, {
    config: { zenuml: { mirrorActors: true } },
  });
  expect(mirrored.svg.match(/class="zenuml-participant-icon"/g)).toHaveLength(2);
  expect(mirrored.svg.match(/#123456/g)).toHaveLength(2);
  const other = createMermaid();
  await other.registerPlugins([icons]);
  expect((await other.render('normal', source)).svg).toEqual(normal.svg);
  expect(normal.svg).not.toContain('#123456');
  expect(optedIn.svg).toContain('#123456');
  const viewBox = /viewBox="[^"]+"/u;
  expect(viewBox.exec(normal.svg)?.[0]).toBe(viewBox.exec(optedIn.svg)?.[0]);
  expect(optedIn.warnings).toEqual([]);
  assertInert(optedIn.svg);
});

it('uses the existing safe fallback for gradients in host Iconify artwork', async () => {
  const mermaid = createMermaid();
  await mermaid.registerPlugins([icons]);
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
  const fallback = await mermaid.render('host', source);
  expect(fallback.svg).not.toContain('<linearGradient');
  expect(fallback.warnings.map((w) => w.code)).toEqual(['ICON_SIMPLIFIED']);
  assertInert(fallback.svg, { scope: 'host' });
});
