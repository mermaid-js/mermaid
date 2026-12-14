import { expect, it, vi } from 'vitest';
import { createDomAdapter } from './dom.ts';
import type { DomHost } from './dom-shared.ts';

function adapter() {
  const prepare = vi.fn<DomHost['prepare']>();
  const renderSync = vi.fn((text: string) => ({
    svg: text,
    diagramType: 'test',
    width: 0,
    height: 0,
    warnings: [],
  }));
  return {
    prepare,
    renderSync,
    dom: createDomAdapter({
      prepare,
      renderSync,
      siteConfig: () => ({}),
      onParseError: () => undefined,
    }),
  };
}

it('mounts the latest update made before the DOM implementation loads', async () => {
  const { dom, prepare } = adapter();
  const element = { innerHTML: '' } as HTMLElement;
  const mounted = dom.mount(element, 'first');
  expect(mounted.element).toBe(element);
  const updated = mounted.update('latest');
  expect(await updated).toBe(await mounted.ready);
  expect(prepare).toHaveBeenCalledExactlyOnceWith('latest', { id: 'mermaid-0', config: undefined });
  expect(mounted.result?.svg).toBe('latest');
  expect(element.innerHTML).toBe('latest');
});

it('keeps the original element when destroyed before the DOM implementation loads', async () => {
  const { dom } = adapter();
  const element = { innerHTML: 'existing' } as HTMLElement;
  const mounted = dom.mount(element, 'drawn');
  mounted.destroy();
  expect((await mounted.ready).svg).toBe('drawn');
  expect(mounted.result).toBeUndefined();
  expect(element.innerHTML).toBe('existing');
});
