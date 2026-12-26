import { describe, expect, it } from 'vitest';
import { checkFragment, type ConfigFragment } from './index.ts';

describe('checkFragment', () => {
  it('accepts a valid fragment with keys, defaults, aliases and theme variables', () => {
    const fragment: ConfigFragment = {
      id: 'sample',
      keys: {
        sample: {
          mode: 0,
          extra: 'open',
          old: 'removed',
          elsewhere: 'moved',
          nested: { flag: 0 },
        },
      },
      defaults: { sample: { mode: 'plain' } },
      aliases: [{ from: 'look', when: 'sketchy', to: 'sample.mode', value: 'sketch' }],
      themeVariables: { sampleInk: 'primaryTextColor' },
    };
    expect(checkFragment(fragment, new Set(['primaryColor']))).toBe(fragment);
  });

  it('rejects missing or non-string ids and non-object keys', () => {
    for (const bad of [null, 42, {}, { id: '' }, { id: 123 }]) {
      expect(() => checkFragment(bad)).toThrow(/needs a non-empty string id/);
    }
    for (const keys of [undefined, null, 'open', []]) {
      expect(() => checkFragment({ id: 'f', keys })).toThrow(/keys must be an object/);
    }
  });

  it('rejects bad key trees, pollution keys and core keys', () => {
    expect(() => checkFragment({ id: 'f', keys: { a: 1 } })).toThrow(/bad key tree at "a"/);
    expect(() => checkFragment({ id: 'f', keys: { a: { b: 'bad' } } })).toThrow(
      /bad key tree at "a\.b"/
    );
    expect(() =>
      checkFragment({ id: 'f', keys: JSON.parse('{"__proto__": 0}') as Record<string, unknown> })
    ).toThrow(/key "__proto__" is not allowed/);
    expect(() => checkFragment({ id: 'f', keys: { a: { constructor: 0 } } })).toThrow(
      /key "constructor" is not allowed/
    );
    expect(() => checkFragment({ id: 'f', keys: { flowchart: 'open' } })).toThrow(
      /"flowchart" is a core config key/
    );
  });

  it('rejects invalid defaults', () => {
    expect(() => checkFragment({ id: 'f', keys: { a: 0 }, defaults: 'bad' })).toThrow(
      /defaults must be an object/
    );
    expect(() => checkFragment({ id: 'f', keys: { a: 0 }, defaults: { other: 1 } })).toThrow(
      /default "other" is not one of its keys/
    );
  });

  it('rejects invalid aliases and aliases touching integrator-only keys', () => {
    expect(() => checkFragment({ id: 'f', keys: {}, aliases: 'bad' })).toThrow(
      /aliases must be an array/
    );
    expect(() => checkFragment({ id: 'f', keys: {}, aliases: [null] })).toThrow(
      /an alias must be an object/
    );
    expect(() => checkFragment({ id: 'f', keys: {}, aliases: [{ from: 1, to: 'a' }] })).toThrow(
      /alias "from" must be a dotted key path/
    );
    expect(() =>
      checkFragment({ id: 'f', keys: {}, aliases: [{ from: 'look', to: '__proto__.x' }] })
    ).toThrow(/alias "to" must be a dotted key path/);
    expect(() =>
      checkFragment({ id: 'f', keys: {}, aliases: [{ from: 'look', to: 'securityLevel' }] })
    ).toThrow(/no alias of "securityLevel"/);
    expect(() =>
      checkFragment({ id: 'f', keys: {}, aliases: [{ from: 'secure.x', to: 'a.b' }] })
    ).toThrow(/no alias of "secure"/);
  });

  it('rejects invalid, core-owned or pollution theme variables', () => {
    expect(() => checkFragment({ id: 'f', keys: {}, themeVariables: [] })).toThrow(
      /themeVariables must be an object/
    );
    expect(() => checkFragment({ id: 'f', keys: {}, themeVariables: { bad: 1 } })).toThrow(
      /theme variable "bad" needs a string/
    );
    expect(() =>
      checkFragment(
        { id: 'f', keys: {}, themeVariables: { primaryColor: '#fff' } },
        new Set(['primaryColor'])
      )
    ).toThrow(/theme variable "primaryColor" is core's/);
    expect(() =>
      checkFragment({
        id: 'f',
        keys: {},
        themeVariables: JSON.parse('{"__proto__": "#fff"}') as Record<string, unknown>,
      })
    ).toThrow(/theme variable "__proto__" is core's/);
  });
});
