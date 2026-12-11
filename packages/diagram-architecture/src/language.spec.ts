import { describe, expect, it } from 'vitest';
import { builtinIcons } from './render/builtins.ts';
import { BUILTIN_ICON_NAMES, language } from './language.ts';

describe('architecture language facet', () => {
  it('offers the icons the renderer draws as built-ins (D505)', () => {
    expect(BUILTIN_ICON_NAMES).toEqual([...builtinIcons().keys()]);
  });

  it.each([
    'db',
    'a-b',
    'x_1',
    '_',
    '9',
    'services',
    'architectures',
    'architecture-betax',
    // The header only as the first word of the text: an id after it, as in v12 (D902).
    'architecture',
    'rows',
    'inx',
    'l',
    'r2',
    'bTitle',
    'Api',
    'In',
  ])('accepts %s as an id of every kind', (name) => {
    for (const kind of ['service', 'junction', 'group']) {
      expect(language.isValidId(name, kind)).toBeUndefined();
    }
  });

  // D508: what v12 cannot lex as one id, wherever an id goes.
  it.each([
    ['', 'empty'],
    ['Backend', 'side'],
    ['L', 'side'],
    ['T1', 'side'],
    ['service', 'keyword'],
    ['architecture-beta', 'keyword'],
    ['in', 'keyword'],
    ['web-', 'not an id'],
    ['-web', 'not an id'],
    ['a b', 'not an id'],
    ['café', 'not an id'],
    ['a.b', 'not an id'],
    ['title', 'title'],
    ['titlebar', 'title'],
    ['accDescr', 'does not read as one id'],
    ['accTitle', 'does not read as one id'],
  ])('refuses %j (%s)', (name, why) => {
    expect(language.isValidId(name)).toContain(why);
  });

  // A suggested name is itself a valid id: `Row` and `Title` lower-cased are refused.
  it.each(['Row', 'Title', 'Rows', 'Backend', 'L', 'T', 'Bx'])(
    'suggests a valid id for %j',
    (name) => {
      const reason = language.isValidId(name) ?? '';
      const suggested = /such as `([^`]+)`/.exec(reason)?.[1];
      expect(suggested).toBeDefined();
      expect(language.isValidId(suggested!)).toBeUndefined();
    }
  );

  it('offers both `architecture` and `architecture-beta` at start, and statements on the `architecture` line', () => {
    const empty = language.parse('', { keepTokens: true, probe: 0 });
    const startLabels = language
      .completions(empty.probe!, { text: '', result: empty })
      .map((c) => c.label);
    expect(startLabels).toEqual(['architecture', 'architecture-beta']);

    const text = 'architecture ';
    const afterHeader = language.parse(text, { keepTokens: true, probe: text.length });
    const lineLabels = language
      .completions(afterHeader.probe!, { text, result: afterHeader })
      .map((c) => c.label);
    expect(lineLabels).toEqual(
      expect.arrayContaining(['service', 'group', 'junction', 'align', 'title'])
    );
  });
});
