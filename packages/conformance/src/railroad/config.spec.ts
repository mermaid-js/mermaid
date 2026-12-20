/**
 * #615: how the `railroad` section's lengths and font size are read, against what 12.2.0 drew.
 * v12 read each through `sanitizeNumberValue` (`styles.ts`): a number as it is, a string through
 * `parseFloat` (`"12px"` is 12), kept when finite and 0 or more. Its style sheet (`getStyles`)
 * shows the values it drew with; {@link V12_DRAWN} holds the expected values (D658): those,
 * printed once from 12.2.0 under the default theme (D863, #1614), with v13's where the cap makes
 * it differ. v13 keeps v12's reading, and adds the cap every ported type has (D515, changeset
 * `config-lengths-checked`): 10000 or more is not drawn (v12 wrote `1e308` into the SVG and lost
 * the drawing).
 */
import { railroadConfig, railroadConfigWarning } from '@mermaid-js/diagram-railroad/testing';
import { describe, expect, it } from 'vitest';

/** A `railroad` section as v12's `getStyles` was given it. */
type Section = Readonly<Record<string, unknown>>;

/**
 * What 12.2.0's style sheet drew for a `railroad` section: `[section, font-size, stroke-width]`.
 * Every `font-size` and every `stroke-width` rule in the sheet had the one value given. The
 * `1e308` row holds the stroke width v13 draws, the default (D515).
 */
const V12_DRAWN: readonly (readonly [Section, string, string])[] = [
  [{ fontSize: '12px', strokeWidth: '12px' }, '12px', '12px'],
  [{ fontSize: ' 3.5 ', strokeWidth: ' 3.5 ' }, '3.5px', '3.5px'],
  [{ fontSize: 7, strokeWidth: 7 }, '7px', '7px'],
  [{ fontSize: 0, strokeWidth: 0 }, '0px', '0px'],
  [{ strokeWidth: 'big' }, '16px', '2px'],
  [{ strokeWidth: -1 }, '16px', '2px'],
  [{ strokeWidth: 1e308 }, '16px', '2px'],
];

/** The drawn `font-size` and `stroke-width` for `section`; a section without a literal fails. */
function v12Drawn(section: Section): { fontSize: string; strokeWidth: string } {
  const key = JSON.stringify(section);
  const row = V12_DRAWN.find(([s]) => JSON.stringify(s) === key);
  if (!row) throw new Error(`no v12 literal for ${key}`);
  return { fontSize: row[1], strokeWidth: row[2] };
}

describe('railroad lengths and font size are read as 12.2.0 read them (#615)', () => {
  it.each([
    ['12px', 12],
    [' 3.5 ', 3.5],
    [7, 7],
    [0, 0],
  ])('takes %j as %d, as v12 drew it', (value, drawn) => {
    expect(v12Drawn({ fontSize: value, strokeWidth: value })).toEqual({
      fontSize: `${drawn}px`,
      strokeWidth: `${drawn}px`,
    });
    const config = railroadConfig({ fontSize: value, strokeWidth: value });
    expect(config.font.size).toBe(drawn);
    expect(config.lengths.strokeWidth).toBe(drawn);
    expect(railroadConfigWarning(config)).toBeUndefined();
  });

  it.each([['big'], [-1]])('drops %j to the default, as v12, now with a warning', (value) => {
    const config = railroadConfig({ strokeWidth: value });
    expect(config.lengths.strokeWidth).toBe(2);
    expect(`${config.lengths.strokeWidth}px`).toBe(v12Drawn({ strokeWidth: value }).strokeWidth);
    expect(railroadConfigWarning(config)?.path).toBe('railroad.strokeWidth');
  });

  it('draws the default for a length of 10000 or more: 1e308 is not drawn (D515)', () => {
    const config = railroadConfig({ strokeWidth: 1e308, fontSize: 1e4, padding: 9999 });
    expect(config.lengths.strokeWidth).toBe(2);
    expect(`${config.lengths.strokeWidth}px`).toBe(v12Drawn({ strokeWidth: 1e308 }).strokeWidth);
    expect(config.font.size).toBeUndefined();
    expect(config.lengths.padding).toBe(9999);
    expect(config.dropped.map((d) => d.split(' ')[0])).toEqual([
      'railroad.strokeWidth',
      'railroad.fontSize',
    ]);
  });
});
