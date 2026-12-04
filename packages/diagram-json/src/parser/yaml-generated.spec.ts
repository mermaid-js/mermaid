import { describe, expect, it } from 'vitest';
import { yamlCategories } from '../generated/yaml.categories.ts';
import { yamlDocs } from '../generated/yaml.docs.ts';
import { YamlKind } from './tokens.ts';

/**
 * The tables `pnpm gen:grammar` makes from `grammar/yaml.ebnf` (D93, D94, D512): every kind of
 * `YamlKind` has a highlight category, and every keyword and operator kind hover explains has
 * a doc.
 */
describe('generated yaml tables (#1633)', () => {
  it('categorise headers, statements, keys, scalars, markers, anchors and comments', () => {
    expect(yamlCategories[YamlKind.Header]).toBe('Keyword');
    expect(yamlCategories[YamlKind.Direction]).toBe('Keyword');
    expect(yamlCategories[YamlKind.DirectionValue]).toBe('Keyword');
    expect(yamlCategories[YamlKind.ClassDef]).toBe('Keyword');
    expect(yamlCategories[YamlKind.Class]).toBe('Keyword');
    expect(yamlCategories[YamlKind.Style]).toBe('Keyword');
    expect(yamlCategories[YamlKind.AccTitle]).toBe('Keyword');
    expect(yamlCategories[YamlKind.AccDescr]).toBe('Keyword');
    expect(yamlCategories[YamlKind.YamlKey]).toBe('Variable');
    expect(yamlCategories[YamlKind.PlainScalar]).toBe('String');
    expect(yamlCategories[YamlKind.String]).toBe('String');
    expect(yamlCategories[YamlKind.Number]).toBe('Number');
    expect(yamlCategories[YamlKind.True]).toBe('Constant');
    expect(yamlCategories[YamlKind.False]).toBe('Constant');
    expect(yamlCategories[YamlKind.Null]).toBe('Constant');
    expect(yamlCategories[YamlKind.BlockHeader]).toBe('Operator');
    expect(yamlCategories[YamlKind.DocMarker]).toBe('Meta');
    expect(yamlCategories[YamlKind.Anchor]).toBe('Meta');
    expect(yamlCategories[YamlKind.Alias]).toBe('Meta');
    expect(yamlCategories[YamlKind.SeqDash]).toBe('Punctuation');
    expect(yamlCategories[YamlKind.Colon]).toBe('Punctuation');
    expect(yamlCategories[YamlKind.YamlComment]).toBe('Comment');
  });

  it('document every keyword and operator kind', () => {
    expect(yamlDocs[YamlKind.Header]).toMatch(/`yaml`/);
    expect(yamlDocs[YamlKind.BlockHeader]).toMatch(/block scalar/);
    for (const [key, kind] of Object.entries(YamlKind)) {
      const c = yamlCategories[kind];
      if (c === 'Keyword' || c === 'Operator') expect(yamlDocs[kind], key).toMatch(/\S/);
    }
  });
});
