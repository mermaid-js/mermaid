import { describe, expect, it } from 'vitest';
import { formatCapture, parseCapture, settingField } from './format.ts';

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
});
