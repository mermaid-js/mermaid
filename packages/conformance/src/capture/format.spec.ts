import { describe, expect, it } from 'vitest';
import {
  decodeModel,
  definedSetting,
  formatCapture,
  packModel,
  PACK_ABOVE,
  parseCapture,
  settingField,
} from './format.ts';

describe('the capture file format', () => {
  it('writes one line per item, sorted by id, id and hash first', () => {
    const text = formatCapture([
      { parse: { accepted: false, error: 'no' }, hash: 'sha256:2', id: 'b' },
      { id: 'a', hash: 'sha256:1', parse: { accepted: true, diagramType: 'pie' } },
    ]);
    expect(text).toBe(
      '{"id":"a","hash":"sha256:1","parse":{"accepted":true,"diagramType":"pie"}}\n' +
        '{"id":"b","hash":"sha256:2","parse":{"accepted":false,"error":"no"}}\n'
    );
    expect(parseCapture(text, 'pie.jsonl').map((l) => l.id)).toEqual(['a', 'b']);
  });

  it('writes a kind captured under settings after the kind, settings sorted, in name order', () => {
    const utc = settingField('parse', { tz: 'UTC', now: '2026-11-05T12:00' });
    const la = settingField('parse', { now: '2026-11-05T12:00', tz: 'America/Los_Angeles' });
    expect(utc).toBe('parse@now=2026-11-05T12:00;tz=UTC');
    const text = formatCapture([
      {
        id: 'a',
        [utc]: { accepted: false, error: 'u' },
        hash: 'sha256:1',
        [la]: { accepted: false, error: 'l' },
      },
    ]);
    expect(Object.keys(JSON.parse(text) as object)).toEqual(['id', 'hash', la, utc]);
  });

  it('refuses a setting whose name or value would make the field ambiguous', () => {
    expect(() => settingField('parse', { 'a=b': 'c' })).toThrow('setting');
    expect(() => settingField('parse', { a: 'b;c' })).toThrow('setting');
    expect(() => settingField('parse', {})).toThrow('setting');
  });

  it('refuses two lines for one id', () => {
    expect(() =>
      formatCapture([
        { id: 'a', hash: 'sha256:1' },
        { id: 'a', hash: 'sha256:2' },
      ])
    ).toThrow('two lines for "a"');
    expect(() => parseCapture('{"id":"a","hash":"x"}\n{"id":"a","hash":"x"}\n', 'f')).toThrow(
      'f:2: "a" is listed twice'
    );
  });

  it('refuses lines out of order, lines without id or hash, and text that is not JSON', () => {
    expect(() => parseCapture('{"id":"b","hash":"x"}\n{"id":"a","hash":"x"}\n', 'f')).toThrow(
      'f:2: "a" is out of order'
    );
    expect(() => parseCapture('{"id":"a"}\n', 'f')).toThrow('f:1: "id" and "hash" must be strings');
    expect(() => parseCapture('[1]\n', 'f')).toThrow('f:1: not an object');
    expect(() => parseCapture('{"id":\n', 'f')).toThrow('f:1: not JSON');
  });

  it('stores a model so that it reads back as the runner compares it', () => {
    const model = { a: [1, undefined, NaN, -0, Infinity, -Infinity], b: undefined, c: { d: 'x' } };
    const stored = JSON.parse(JSON.stringify(packModel(model))) as unknown;
    const back = decodeModel(stored) as typeof model;
    expect(back).toEqual({ a: [1, undefined, NaN, -0, Infinity, -Infinity], c: { d: 'x' } });
    expect(Object.is(back.a[3], -0)).toBe(true);
    expect('b' in back).toBe(false);
  });

  it('refuses a model value that is not plain data', () => {
    expect(() => packModel({ m: new Map() })).toThrow('model value at "m" is not plain data');
  });

  it('compresses a model longer than the limit, and reads it back', () => {
    const model = { cells: Array.from({ length: PACK_ABOVE / 10 }, (_, i) => ({ id: `c${i}` })) };
    const stored = packModel(model) as { $v12: string; data: string };
    expect(stored.$v12).toBe('brotli');
    expect(stored.data.length).toBeLessThan(JSON.stringify(model).length / 5);
    expect(decodeModel(JSON.parse(JSON.stringify(stored)))).toEqual(model);
  });
});

/**
 * Item 2 of the #1621 review (D863): a setting named by a label for something defined in code (a
 * config variant, replaced lexer rules) carries a short hash of that definition, so changing the
 * definition makes the capture stale.
 */
describe('definedSetting', () => {
  const rules = { 13: (input: string) => /^(?:\s+)/.exec(input) };

  it('adds a short hash of the definition to the setting, and keeps the label', () => {
    const setting = definedSetting({ config: 'horizontal' }, { chartOrientation: 'horizontal' });
    expect(setting.config).toBe('horizontal');
    expect(setting.def).toMatch(/^[0-9a-f]{8}$/);
    expect(settingField('layout', setting)).toBe(`layout@config=horizontal;def=${setting.def}`);
  });

  it('gives the same hash for the same definition', () => {
    expect(definedSetting({ rules: 'D431' }, [rules])).toEqual(
      definedSetting({ rules: 'D431' }, [{ 13: (input: string) => /^(?:\s+)/.exec(input) }])
    );
  });

  it('changes the hash when the definition changes: a value, a key, a regex', () => {
    const def = (d: unknown) => definedSetting({ rules: 'D431' }, d).def;
    const base = def([rules, /a/]);
    expect(def([{ 14: rules[13] }, /a/])).not.toBe(base);
    expect(def([rules, /b/])).not.toBe(base);
    expect(def([rules, /a/i])).not.toBe(base);
    expect(def({ chartOrientation: 'horizontal' })).not.toBe(def({ chartOrientation: 'vertical' }));
  });

  it('reads a function only as being there: tsx and vitest transform its source apart', () => {
    const def = (d: unknown) => definedSetting({ rules: 'D431' }, d).def;
    expect(def([{ 13: (input: string) => /^(?:\s*)/.exec(input) }])).toBe(def([rules]));
  });
});
