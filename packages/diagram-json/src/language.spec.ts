import { describe, expect, it } from 'vitest';
import { Kind } from '@mermaid-js/core/parser-kit';
import type { CompletionItem } from '@mermaid-js/core/parser-kit';
import { jsonDocs, jsonLanguage, JsonTokenKind, language, yamlDocs, YamlKind } from './language.ts';
import { parseYamlDiagram } from './parser/yaml.ts';

const CURSOR = '|';

function split(marked: string): [text: string, at: number] {
  const at = marked.indexOf(CURSOR);
  return [marked.slice(0, at) + marked.slice(at + 1), at];
}

function complete(marked: string): CompletionItem[] {
  const [text, at] = split(marked);
  const result = language.parse(text, { keepTokens: true, probe: at });
  return result.probe ? language.completions(result.probe, { text, result }) : [];
}

const labels = (marked: string) => complete(marked).map((c) => c.label);

function hover(marked: string, cursor = '|') {
  const offset = marked.indexOf(cursor);
  const text = marked.slice(0, offset) + marked.slice(offset + 1);
  const result = language.parse(text, { keepTokens: true });
  const t = result.tokens!;
  let token: { kind: number; range: { start: number; end: number } } | undefined;
  for (let j = 0; j < t.length; j++) {
    const start = t.start[j]!;
    const end = t.end[j]!;
    if (start <= offset && offset < end) {
      token = { kind: t.kind[j]!, range: { start, end } };
      break;
    }
  }
  const h = language.hover({ offset, ...(token ? { token } : {}) }, { text, result });
  return h && { text: text.slice(h.range.start, h.range.end), contents: h.contents };
}

const DOC = [
  'yaml',
  'classDef hot fill:#fff5ad,stroke:#ca8a04',
  'services:',
  '  web:',
  '    image: nginx',
  '    ports: [80, 443]',
  '',
].join('\n');

describe('the json/yaml language facet (#1633)', () => {
  it('exports the facet under `language` and includes YAML token categories', () => {
    expect(language).toBe(jsonLanguage);
    expect(language.id).toBe('json');
    expect(language.categories[JsonTokenKind.Header]).toBe('Keyword');
    expect(language.categories[YamlKind.YamlKey]).toBe('Variable');
    expect(language.categories[YamlKind.PlainScalar]).toBe('String');
    expect(language.categories[YamlKind.BlockHeader]).toBe('Operator');
    expect(language.categories[YamlKind.DocMarker]).toBe('Meta');
    expect(language.categories[YamlKind.Anchor]).toBe('Meta');
    expect(language.categories[YamlKind.Alias]).toBe('Meta');
    expect(language.categories[YamlKind.SeqDash]).toBe('Punctuation');
    expect(language.categories[YamlKind.YamlComment]).toBe('Comment');
  });

  it('offers yaml and json headers at document start', () => {
    expect(labels('|')).toEqual(['json', 'json-beta', 'yaml', 'yaml-beta']);
    expect(labels('ya|')).toEqual(['yaml', 'yaml-beta']);
    expect(labels('yaml-|')).toEqual(['yaml-beta']);
    expect(labels('ya|ml\na: 1')).toEqual(['yaml', 'yaml-beta']);
    const ya = complete('ya|').find((c) => c.label === 'yaml');
    expect(ya?.documentation).toBe(yamlDocs[YamlKind.Header]);
  });

  it('offers pre-body statement keywords and operands, and nothing after the body starts', () => {
    expect(labels('yaml\n|')).toEqual([
      'direction',
      'classDef',
      'class',
      'style',
      'accTitle',
      'accDescr',
    ]);
    expect(labels('yaml\n|\na: 1')).toEqual([
      'direction',
      'classDef',
      'class',
      'style',
      'accTitle',
      'accDescr',
    ]);
    expect(labels('yaml\ncla|\na: 1')).toEqual(['classDef', 'class']);
    expect(labels('yaml\nclassDef|\na: 1')).toEqual(['classDef']);
    expect(labels('yaml |')).toEqual([]);
    expect(labels('yaml |\na: 1')).toEqual([]);
    expect(labels('yaml\ndirection TB |')).toEqual([]);
    expect(labels('yaml\ndirection TB |\na: 1')).toEqual([]);
    expect(labels('yaml\nclassDef hot fill:#f00\nclass a hot |')).toEqual([]);
    expect(labels('yaml\na@{ view: collapsed } |')).toEqual([]);
    expect(labels('yaml\naccDescr { hi } |')).toEqual([]);
    expect(labels('yaml\naccTitle: |')).toEqual([]);
    expect(labels('yaml\naccDescr: |')).toEqual([]);
    expect(labels('yaml\ndirection |\na: 1')).toEqual(['TB', 'TD', 'BT', 'LR', 'RL']);
    expect(labels('yaml\nclassDef hot fill:#f00\nclass a |\na: 1')).toEqual(['hot']);
    expect(labels('yaml\na@{ |}\na: 1')).toEqual(['view: collapsed', 'view: expanded']);
    expect(labels('yaml\na: 1\n|')).toEqual([]);
    expect(labels('yaml\n# note\n|')).toEqual([]);
    expect(labels('yaml\n%% cla|\na: 1')).toEqual([]);
    expect(labels('yaml\naccTitle: dir|\na: 1')).toEqual([]);
    expect(labels('yaml\ndir|ection: RL')).toEqual([]);
  });

  it('offers statement keywords on indented first-line prefixes, and not after body starts (#1626)', () => {
    expect(labels('yaml\n  cla|\na: 1')).toEqual(['classDef', 'class']);
    expect(labels('yaml\n  cl|a\na: 1')).toEqual(['classDef', 'class']);
    expect(labels('yaml\n    dir|\na: 1')).toEqual(['direction']);
    expect(labels('yaml\n  cla|\n  a: 1')).toEqual(['classDef', 'class']);
    expect(labels('yaml\n  cla|')).toEqual(['classDef', 'class']);
    expect(labels('yaml\n  dir|ection: RL')).toEqual([]);
    expect(labels('yaml\n  # note\n  cla|\na: 1')).toEqual([]);
    expect(labels('yaml\n  a\n  cla|')).toEqual([]);
    expect(complete('yaml\n  cla|\na: 1').map((c) => [c.label, c.range])).toEqual([
      ['classDef', { start: 7, end: 10 }],
      ['class', { start: 7, end: 10 }],
    ]);
  });

  it('offers document paths after class, style and fold paths', () => {
    expect(labels('yaml\nclass |\nservices:\n  web:\n    image: nginx')).toEqual(['$', 'services']);
    expect(labels('yaml\nclass services.|\nservices:\n  web:\n    image: nginx')).toEqual([
      'services.web',
    ]);
    expect(labels('yaml\nstyle services.web.|\nservices:\n  web:\n    image: nginx')).toEqual([
      'services.web.image',
    ]);
    expect(
      labels('yaml\nservices.|@{ view: collapsed }\nservices:\n  web:\n    image: nginx')
    ).toEqual(['services.web']);
  });

  it('recovers paths when an earlier statement or the YAML body has errors (tree mode)', () => {
    expect(
      labels('yaml\ndirection BAD\nclass services.|\nservices:\n  web:\n    image: nginx')
    ).toEqual(['services.web']);
    expect(
      labels('yaml\nclass services.|\nservices:\n  web:\n    image: nginx\n  broken: [1,')
    ).toEqual(['services.web']);
    expect(
      labels(
        'yaml\ndirection BAD\nclass services.|\nservices:\n  web:\n    image: nginx\n  broken: [1,'
      )
    ).toEqual(['services.web']);
  });

  it('hovers YAML headers, keywords, block scalar headers, paths and classes', () => {
    expect(hover('ya|ml\na: 1')?.contents).toContain(yamlDocs[YamlKind.Header]!);
    expect(hover('js|on\n{}')?.contents).toContain(jsonDocs[JsonTokenKind.Header]!);
    expect(hover('yaml\nmsg: ¦|\n  hello', '¦')?.contents).toContain(
      yamlDocs[YamlKind.BlockHeader]!
    );
    expect(hover(`yaml\nclassDef hot fill:#f00\nclass services.|web hot\n${DOC.slice(5)}`)).toEqual(
      {
        text: 'services.web',
        contents: '**path** `services.web`\n\nValue: object, 2 keys.',
      }
    );
    expect(
      hover(`yaml\nclassDef hot fill:#f00\nclass services.web h|ot\n${DOC.slice(5)}`)?.contents
    ).toContain('fill:#f00');
    expect(labels('yaml\nclass |\nbase: &base\n  host: db\nreplica: *base\n')).toContain('replica');
    expect(hover('yaml\nclass repl|ica hot\nbase: &base\n  host: db\nreplica: *base\n')).toEqual({
      text: 'replica',
      contents: '**path** `replica`\n\nValue: alias *base.',
    });
  });

  it('keeps `#` inside YAML keys and plain scalars when not preceded by whitespace', () => {
    const src = 'yaml\na#b: 1\nb: true#foo\nc: 123#foo\nd: { a#b: true#foo }\n';
    const result = language.parse(src, { keepTokens: true });
    expect(result.diagnostics).toEqual([]);
    const t = result.tokens!;
    const pairs = Array.from({ length: t.length }, (_, i) => [
      t.kind[i],
      src.slice(t.start[i], t.end[i]),
    ]);
    expect(pairs.some(([k]) => k === Kind.Error)).toBe(false);
    expect(pairs).toContainEqual([YamlKind.YamlKey, 'a#b']);
    expect(pairs).toContainEqual([YamlKind.PlainScalar, 'true#foo']);
    expect(pairs).toContainEqual([YamlKind.PlainScalar, '123#foo']);
  });

  it('accepts a directive-split YAML header followed by newline and body', () => {
    const r = parseYamlDiagram('ya%%{init: {}}%%ml\na: 1');
    expect(r.diagnostics).toEqual([]);
    expect(r.model.root).toMatchObject({
      type: 'object',
      members: [{ key: 'a', value: { type: 'number', text: '1' } }],
    });
  });
});
