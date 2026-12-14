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
