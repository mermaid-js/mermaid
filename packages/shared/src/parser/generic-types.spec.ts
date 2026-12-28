import { describe, expect, it } from 'vitest';
import { LITERAL, parseGenericTypes, REFERENCES } from './generic-types.ts';

describe('parseGenericTypes', () => {
  // v12 `diagrams/common/common.spec.ts`, "generic parser".
  it.each([
    ['test~T~', 'test<T>'],
    ['test~Array~Array~string~~~', 'test<Array<Array<string>>>'],
    ['test~Array~Array~string[]~~~', 'test<Array<Array<string[]>>>'],
    ['test ~Array~Array~string[]~~~', 'test <Array<Array<string[]>>>'],
    ['~test', '~test'],
    ['~test~T~', '~test<T>'],
  ])('reads %s as v12 did: %s', (input, expected) => {
    expect(parseGenericTypes(input)).toBe(expected);
  });

  it.each([
    ['Map~K, V~', 'Map<K, V>'],
    ['Map~K,V~ m, List~T~ l', 'Map<K,V> m, List<T> l'],
    ['a,b', 'a,b'],
    [',~T~,', ',<T>,'],
    ['', ''],
    ['~', '~'],
  ])('joins the sets around a comma only inside one pair: %s', (input, expected) => {
    expect(parseGenericTypes(input)).toBe(expected);
  });

  it.each([
    ['Either~List~Foo~,Pojo~', 'Either<List<Foo>,Pojo>'],
    ['Dictionary~KeyType,List~ElType~~ Dict', 'Dictionary<KeyType,List<ElType>> Dict'],
    ['List~List~(int x, int y)~~ test', 'List<List<(int x, int y)>> test'],
    ['Map~A, B, C~', 'Map<A, B, C>'],
    ['Map~K, List~V~~ m, Set~T~ s', 'Map<K, List<V>> m, Set<T> s'],
  ])('keeps a comma inside a generic in that generic: %s', (input, expected) => {
    expect(parseGenericTypes(input)).toBe(expected);
  });

  it.each([
    ['~test~T~, a', '~test<T>, a'],
    ['a~b, c', 'a~b, c'],
  ])('splits as v12 did when the generics do not nest: %s', (input, expected) => {
    expect(parseGenericTypes(input)).toBe(expected);
  });

  it('writes the brackets it is given', () => {
    expect(parseGenericTypes('List~Data~', LITERAL)).toBe('List<Data>');
    expect(parseGenericTypes('List~Data~', REFERENCES)).toBe('List&lt;Data&gt;');
    expect(parseGenericTypes('Box~List~B~~', REFERENCES)).toBe('Box&lt;List&lt;B&gt;&gt;');
  });
});
