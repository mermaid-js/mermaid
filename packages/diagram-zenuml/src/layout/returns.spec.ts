import fixture from './returns.fixture.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { nightlyFixture } from '../mmd.fixtures.ts';
import { parseZenuml } from '../parser/index.ts';
import { zenuml } from '../plugin.ts';
import { layoutZenuml } from './index.ts';

const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });

function returns(source: string): string[] {
  const { model } = parseZenuml(source);
  const layout = layoutZenuml(model, {
    config: { zenuml: zenuml.configDefaults },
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
  it('draws the quoted explicit return before the assignment return in the same block', () => {
    const labels = returns(nightlyFixture('core-syntax'));
    const issued = labels.indexOf('DB->API issued');
    expect(issued).toBeGreaterThanOrEqual(0);
    expect(labels[issued + 1]).toBe('DB->API receipt');
  });

  it('draws no assignment return for a self call', () => {
    expect(returns(fixture.self)).toEqual([]);
  });

  it('labels a typed assignment return with the name only', () => {
    expect(returns(fixture.typed)).toEqual(['B->A r']);
  });
});
