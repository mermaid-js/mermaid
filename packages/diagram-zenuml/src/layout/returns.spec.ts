import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { parseZenuml } from '../parser/index.ts';
import { zenuml } from '../plugin.ts';
import { layoutZenuml } from './index.ts';

const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });

function returns(body: string): string[] {
  const { model } = parseZenuml(`zenuml\n${body}`);
  const layout = layoutZenuml(model, {
    config: { ...zenuml.configDefaults },
    measurer: tableMeasurer,
    theme,
    units: pxProfile,
    warn: () => undefined,
  });
  return layout.messages
    .filter((m) => m.kind === 'return')
    .map((m) => `${m.from}->${m.to} ${m.label}`);
}

/** Return arrows as ZenUML draws them. */
describe('return arrows', () => {
  it('draws the assignment return after an explicit return in the block', () => {
    expect(returns('A.m() {\n  x = B.n() {\n    return y\n  }\n}')).toEqual(['B->A y', 'B->A x']);
  });

  it('draws no assignment return for a self call', () => {
    expect(returns('A.m() {\n  x = A.self()\n}')).toEqual([]);
  });

  it('labels a typed assignment return with the name only', () => {
    expect(returns('A.m() {\n  Receipt r = B.n()\n}')).toEqual(['B->A r']);
  });

  it('draws a quoted return value without its quotes', () => {
    expect(returns('A.m() {\n  return "not found"\n}')).toEqual(['A->_STARTER_ not found']);
  });
});
