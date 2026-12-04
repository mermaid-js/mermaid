/**
 * Anchors and aliases in `parseYamlDocument(src, { tree: true, anchors: true })` (D871, #1631).
 */
import { LineIndex } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseYamlDocument } from './index.ts';
import type {
  YamlAliasNode,
  YamlMapNode,
  YamlPair,
  YamlScalarNode,
  YamlSeqNode,
  YamlTreeOptions,
  YamlTreeResult,
} from './index.ts';

describe('parseYamlDocument anchors and aliases: scalars (D871)', () => {
  it('anchors plain, quoted, block, and empty scalars and resolves aliases to them', () => {
    const src = [
      'plain: &p hello',
      "single: &s 'it''s'",
      'double: &d "line\\nbreak"',
      'lit: &l |',
      '  a',
      '  b',
      'fold: &f >-',
      '  one',
      '  two',
      'empty: &e',
      'useP: *p',
      'useS: *s',
      'useD: *d',
      'useL: *l',
      'useF: *f',
      'useE: *e',
      '',
    ].join('\n');

    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({
      plain: 'hello',
      single: "it's",
      double: 'line\nbreak',
      lit: 'a\nb\n',
      fold: 'one two',
      empty: null,
      useP: 'hello',
      useS: "it's",
      useD: 'line\nbreak',
      useL: 'a\nb\n',
      useF: 'one two',
      useE: null,
    });

    const root = r.root as YamlMapNode;
    const byKey = new Map(root.pairs.map((p: YamlPair) => [p.key, p.value]));
    const cases: [string, string, string, unknown][] = [
      ['plain', 'useP', 'p', 'hello'],
      ['single', 'useS', 's', "it's"],
      ['double', 'useD', 'd', 'line\nbreak'],
      ['lit', 'useL', 'l', 'a\nb\n'],
      ['fold', 'useF', 'f', 'one two'],
      ['empty', 'useE', 'e', null],
    ];
    for (const [defKey, useKey, name, val] of cases) {
      const defNode = byKey.get(defKey) as YamlScalarNode;
      const useNode = byKey.get(useKey) as YamlAliasNode;
      expect(defNode.kind).toBe('scalar');
      expect(defNode.anchor).toBe(name);
      expect(defNode.value).toBe(val);
      expect(useNode.kind).toBe('alias');
      expect(useNode.name).toBe(name);
      expect(useNode.target).toBe(defNode);
      expect(src.slice(useNode.range.start, useNode.range.end)).toBe(`*${name}`);
    }
    const plainNode = byKey.get('plain') as YamlScalarNode;
    expect(src.slice(plainNode.range.start, plainNode.range.end)).toBe('hello');
  });

  it('rejects tags, anchors, and aliases when anchors option is omitted or false', () => {
    const src = 'a: &x 1\nb: *x\n';
    expect(parseYamlDocument(src).diagnostics[0]?.code).toBe('YAML_SYNTAX');
    expect(parseYamlDocument(src, { tree: true }).diagnostics.map((d) => d.code)).toEqual([
      'YAML_SYNTAX',
      'YAML_SYNTAX',
    ]);
    expect(
      parseYamlDocument(src, { tree: true, anchors: false }).diagnostics.map((d) => d.code)
    ).toEqual(['YAML_SYNTAX', 'YAML_SYNTAX']);
    expect(parseYamlDocument('a: !tag 1\n').diagnostics[0]?.code).toBe('YAML_SYNTAX');
    expect(parseYamlDocument('a: !tag 1\n').diagnostics[0]?.message).toBe(
      'Invalid YAML: tags, anchors and aliases (`!`, `&`, `*`) are not supported.'
    );
    expect(parseYamlDocument('a: !tag 1\n', { tree: true }).diagnostics[0]?.message).toBe(
      'Invalid YAML: tags, anchors and aliases (`!`, `&`, `*`) are not supported.'
    );
  });
});

describe('parseYamlDocument anchors and aliases: block collections and cycles', () => {
  it('anchors block mappings and block sequences and resolves aliases', () => {
    const src = [
      'services:',
      '  db: &db',
      '    image: postgres',
      '  replica: *db',
      '  ports: &p',
      '    - 5432',
      '  samePorts: *p',
      'compactSeq: &cs',
      '- a',
      '- b',
      'useCs: *cs',
      '',
    ].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({
      services: {
        db: { image: 'postgres' },
        replica: { image: 'postgres' },
        ports: [5432],
        samePorts: [5432],
      },
      compactSeq: ['a', 'b'],
      useCs: ['a', 'b'],
    });
    const root = r.root as YamlMapNode;
    const services = root.pairs[0]!.value as YamlMapNode;
    const db = services.pairs[0]!.value as YamlMapNode;
    const replica = services.pairs[1]!.value as YamlAliasNode;
    const ports = services.pairs[2]!.value as YamlSeqNode;
    const samePorts = services.pairs[3]!.value as YamlAliasNode;
    expect(db.anchor).toBe('db');
    expect(src.slice(db.range.start, db.range.end)).toBe('image: postgres');
    expect(replica).toMatchObject({ kind: 'alias', name: 'db' });
    expect(replica.target).toBe(db);
    expect(ports.anchor).toBe('p');
    expect(samePorts.target).toBe(ports);
    const compactSeq = root.pairs[1]!.value as YamlSeqNode;
    const useCs = root.pairs[2]!.value as YamlAliasNode;
    expect(compactSeq.anchor).toBe('cs');
    expect(useCs.target).toBe(compactSeq);
  });

  it('anchors items inside block sequences, including nested blocks and empty items', () => {
    const src = ['- &m', '  x: 1', '- *m', '- &s', '  - a', '- *s', '- &e', '- *e', ''].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual([{ x: 1 }, { x: 1 }, ['a'], ['a'], null, null]);
    const root = r.root as YamlSeqNode;
    expect((root.items[0] as YamlMapNode).anchor).toBe('m');
    expect((root.items[1] as YamlAliasNode).target).toBe(root.items[0]);
    expect((root.items[2] as YamlSeqNode).anchor).toBe('s');
    expect((root.items[3] as YamlAliasNode).target).toBe(root.items[2]);
    expect((root.items[4] as YamlScalarNode).anchor).toBe('e');
    expect((root.items[5] as YamlAliasNode).target).toBe(root.items[4]);

    const seqEmpty = '- &e\n- *e\n';
    const se = parseYamlDocument(seqEmpty, { tree: true, anchors: true });
    expect(se.diagnostics).toEqual([]);
    const seEmptyAt = seqEmpty.indexOf('&e') + 2;
    expect(((se.root as YamlSeqNode).items[0] as YamlScalarNode).range).toEqual({
      start: seEmptyAt,
      end: seEmptyAt,
    });

    const mapEmpty = 'a:\n  &x  # note\nb: *x\n';
    const me = parseYamlDocument(mapEmpty, { tree: true, anchors: true });
    expect(me.diagnostics).toEqual([]);
    expect(me.value).toEqual({ a: null, b: null });
    const meEmptyAt = mapEmpty.indexOf('&x') + 2;
    const meRoot = me.root as YamlMapNode;
    expect((meRoot.pairs[0]!.value as YamlScalarNode).anchor).toBe('x');
    expect((meRoot.pairs[0]!.value as YamlScalarNode).range).toEqual({
      start: meEmptyAt,
      end: meEmptyAt,
    });
    expect((meRoot.pairs[1]!.value as YamlAliasNode).target).toBe(meRoot.pairs[0]!.value);
  });

  it('handles anchors at root and on an indented line before the value', () => {
    const mapSrc = '&root\na: 1\nb: *root\n';
    const m = parseYamlDocument(mapSrc, { tree: true, anchors: true });
    expect(m.diagnostics).toEqual([]);
    const mv = m.value as Record<string, unknown>;
    expect(mv.a).toBe(1);
    expect(mv.b).toBe(mv);
    const mRoot = m.root as YamlMapNode;
    expect(mRoot.anchor).toBe('root');
    expect((mRoot.pairs[1]!.value as YamlAliasNode).target).toBe(mRoot);

    const seqSrc = '&root\n- 1\n- *root\n';
    const s = parseYamlDocument(seqSrc, { tree: true, anchors: true });
    expect(s.diagnostics).toEqual([]);
    const sv = s.value as unknown[];
    expect(sv[0]).toBe(1);
    expect(sv[1]).toBe(sv);
    const sRoot = s.root as YamlSeqNode;
    expect(sRoot.anchor).toBe('root');
    expect((sRoot.items[1] as YamlAliasNode).target).toBe(sRoot);

    const scalarSrc = '&root hello\n';
    const sc = parseYamlDocument(scalarSrc, { tree: true, anchors: true });
    expect(sc.diagnostics).toEqual([]);
    expect(sc.value).toBe('hello');
    expect(sc.root).toMatchObject({ kind: 'scalar', value: 'hello', anchor: 'root' });

    const indentedSrc = 'k:\n  &a\n  x: 1\n  self: *a\no: *a\n';
    const ind = parseYamlDocument(indentedSrc, { tree: true, anchors: true });
    expect(ind.diagnostics).toEqual([]);
    const iv = ind.value as { k: { x: number; self: unknown }; o: unknown };
    expect(iv.k.x).toBe(1);
    expect(iv.k.self).toBe(iv.k);
    expect(iv.o).toBe(iv.k);
  });

  it('handles self-referential cycles in block mappings and sequences without infinite recursion', () => {
    const src = [
      'node: &self',
      '  label: head',
      '  next: *self',
      '  nested:',
      '    up: *self',
      'ring: &ring',
      '  - item',
      '  - *ring',
      '',
    ].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    const v = r.value as {
      node: { label: string; next: unknown; nested: { up: unknown } };
      ring: unknown[];
    };
    expect(v.node.label).toBe('head');
    expect(v.node.next).toBe(v.node);
    expect(v.node.nested.up).toBe(v.node);
    expect(v.ring[0]).toBe('item');
    expect(v.ring[1]).toBe(v.ring);

    const root = r.root as YamlMapNode;
    const nodeMap = root.pairs[0]!.value as YamlMapNode;
    const nextAlias = nodeMap.pairs[1]!.value as YamlAliasNode;
    const nestedMap = nodeMap.pairs[2]!.value as YamlMapNode;
    const upAlias = nestedMap.pairs[0]!.value as YamlAliasNode;
    expect(nextAlias.target).toBe(nodeMap);
    expect(upAlias.target).toBe(nodeMap);

    const ringSeq = root.pairs[1]!.value as YamlSeqNode;
    expect((ringSeq.items[1] as YamlAliasNode).target).toBe(ringSeq);
  });
});

describe('parseYamlDocument anchors and aliases: flow collections', () => {
  it('supports anchors, aliases, empty anchors, and cycles inside flow mappings and sequences', () => {
    const src = [
      'm: &m { a: &x 1, b: *x, c: &e, d: *e, self: *m }',
      's: &s [ &y "hi", *y, &z, *z, *s ]',
      'compact: &c{ k: &v[1, 2], copy: *v }',
      'useC: *c',
      '',
    ].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    const v = r.value as {
      m: { a: number; b: number; c: null; d: null; self: unknown };
      s: unknown[];
      compact: { k: number[]; copy: number[] };
      useC: unknown;
    };
    expect(v.m.a).toBe(1);
    expect(v.m.b).toBe(1);
    expect(v.m.c).toBeNull();
    expect(v.m.d).toBeNull();
    expect(v.m.self).toBe(v.m);
    expect(v.s[0]).toBe('hi');
    expect(v.s[1]).toBe('hi');
    expect(v.s[2]).toBeNull();
    expect(v.s[3]).toBeNull();
    expect(v.s[4]).toBe(v.s);
    expect(v.compact).toEqual({ k: [1, 2], copy: [1, 2] });
    expect(v.useC).toBe(v.compact);

    const root = r.root as YamlMapNode;
    const mNode = root.pairs[0]!.value as YamlMapNode;
    expect(mNode.anchor).toBe('m');
    expect(src.slice(mNode.range.start, mNode.range.end)).toBe(
      '{ a: &x 1, b: *x, c: &e, d: *e, self: *m }'
    );
    expect((mNode.pairs[4]!.value as YamlAliasNode).target).toBe(mNode);

    const sNode = root.pairs[1]!.value as YamlSeqNode;
    expect(sNode.anchor).toBe('s');
    expect((sNode.items[4] as YamlAliasNode).target).toBe(sNode);
  });

  it('supports anchored root flow collections, including cycles and recovery', () => {
    const mapSrc = '&r { a: 1, b: *r }';
    const m = parseYamlDocument(mapSrc, { tree: true, anchors: true });
    expect(m.diagnostics).toEqual([]);
    const mv = m.value as { a: number; b: unknown };
    expect(mv.a).toBe(1);
    expect(mv.b).toBe(mv);
    expect((m.root as YamlMapNode).anchor).toBe('r');

    const seqSrc = '&r [1, *r]';
    const s = parseYamlDocument(seqSrc, { tree: true, anchors: true });
    expect(s.diagnostics).toEqual([]);
    const sv = s.value as unknown[];
    expect(sv[0]).toBe(1);
    expect(sv[1]).toBe(sv);
    expect((s.root as YamlSeqNode).anchor).toBe('r');

    const recSrc = '&r { ok: 1, bad: *missing, self: *r }';
    const rec = parseYamlDocument(recSrc, { tree: true, anchors: true });
    expect(rec.diagnostics).toHaveLength(1);
    expect(rec.diagnostics[0]?.range).toEqual({
      start: recSrc.indexOf('*missing'),
      end: recSrc.indexOf('*missing') + '*missing'.length,
    });
    const rv = rec.value as { ok: number; self: unknown };
    expect(rv.ok).toBe(1);
    expect(rv.self).toBe(rv);
  });
});

describe('parseYamlDocument anchors and aliases: redefinition and errors', () => {
  it('resolves aliases to the latest prior anchor when an anchor name is redefined', () => {
    const src = [
      'a: &x',
      '  v: 1',
      'first: *x',
      'b: &x',
      '  v: 2',
      'second: *x',
      'c: &x 3',
      'third: *x',
      '',
    ].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({
      a: { v: 1 },
      first: { v: 1 },
      b: { v: 2 },
      second: { v: 2 },
      c: 3,
      third: 3,
    });
    const root = r.root as YamlMapNode;
    const aNode = root.pairs[0]!.value as YamlMapNode;
    const firstAlias = root.pairs[1]!.value as YamlAliasNode;
    const bNode = root.pairs[2]!.value as YamlMapNode;
    const secondAlias = root.pairs[3]!.value as YamlAliasNode;
    const cNode = root.pairs[4]!.value as YamlScalarNode;
    const thirdAlias = root.pairs[5]!.value as YamlAliasNode;
    expect(firstAlias.target).toBe(aNode);
    expect(secondAlias.target).toBe(bNode);
    expect(thirdAlias.target).toBe(cNode);
  });

  it('redefines an anchor inside an anchored collection using serialization order', () => {
    const src = 'a: &x\n  b: &x 2\n  inner: *x\nafter: *x\n';
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({ a: { b: 2, inner: 2 }, after: 2 });
    const root = r.root as YamlMapNode;
    const aNode = root.pairs[0]!.value as YamlMapNode;
    const bNode = aNode.pairs[0]!.value as YamlScalarNode;
    expect((aNode.pairs[1]!.value as YamlAliasNode).target).toBe(bNode);
    expect((root.pairs[1]!.value as YamlAliasNode).target).toBe(bNode);
  });

  it('reports an unknown alias at its exact position and recovers in tree mode', () => {
    const src = 'ok: 1\nbad: *missing\nafter: 2\n';
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.value).toEqual({ ok: 1, after: 2 });
    expect(r.diagnostics).toHaveLength(1);
    const [d] = r.diagnostics;
    expect(d?.severity).toBe('error');
    expect(d?.code).toBe('YAML_SYNTAX');
    expect(src.slice(d!.range.start, d!.range.end)).toBe('*missing');
    const pos = new LineIndex(src).position(d!.range.start);
    expect(`${pos.line + 1}:${pos.column + 1}`).toBe('2:6');
    const root = r.root as YamlMapNode;
    expect(root.pairs.map((p) => [p.key, p.value !== undefined])).toEqual([
      ['ok', true],
      ['bad', false],
      ['after', true],
    ]);
  });

  it('rejects duplicate anchors, anchored aliases, empty names, trailing text, and tags', () => {
    const cases: [string, string][] = [
      ['a: &x &y 1\n', '&y'],
      ['a: &x\n  &y 1\n', '&y'],
      ['y: &y 1\na: &x *y\n', '*y'],
      ['y: &y 1\na: &x\n  *y\n', '*y'],
      ['a: &\n  b: 1\n', '&'],
      ['a: *\n', '*'],
      ['a: &x 1\nb: *x extra\n', 'extra'],
      ['a: !tag 1\n', '!tag'],
      ['{ a: & 1 }\n', '&'],
      ['{ a: * }\n', '*'],
    ];
    for (const [src, at] of cases) {
      const opts: YamlTreeOptions = { tree: true, anchors: true };
      const r: YamlTreeResult = parseYamlDocument(src, opts);
      expect(
        r.diagnostics.some((d) => d.severity === 'error'),
        src
      ).toBe(true);
      const err = r.diagnostics.find((d) => d.severity === 'error')!;
      expect(err.range.start, src).toBe(src.indexOf(at));
    }
    expect(
      parseYamlDocument('a: !tag 1\n', { tree: true, anchors: true }).diagnostics[0]?.message
    ).toBe('Invalid YAML: tags (`!`) are not supported.');
    expect(
      parseYamlDocument('{ a: !tag 1 }\n', { tree: true, anchors: true }).diagnostics[0]?.message
    ).toBe('Invalid YAML: tags (`!`) are not supported.');
  });

  it('keeps prototype-key protection for anchor names and anchored objects', () => {
    const src = 'a: &__proto__ 1\nb: *__proto__\nc: *toString\nd: 2\n';
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.value).toEqual({ a: 1, b: 1, d: 2 });
    expect(r.diagnostics).toHaveLength(1);
    expect(src.slice(r.diagnostics[0]!.range.start, r.diagnostics[0]!.range.end)).toBe('*toString');

    const rootFlow = '{ a: &__proto__ 1, b: *__proto__, c: *toString }';
    const rf = parseYamlDocument(rootFlow, { tree: true, anchors: true });
    expect(rf.value).toEqual({ a: 1, b: 1 });
    expect(rf.diagnostics).toHaveLength(1);
    expect(rootFlow.slice(rf.diagnostics[0]!.range.start, rf.diagnostics[0]!.range.end)).toBe(
      '*toString'
    );
  });

  it('resolves anchors and aliases inside an indented slice (start, end, indent)', () => {
    const src = 'yaml\n  db: &db\n    host: localhost\n  replica: *db\n';
    const r = parseYamlDocument(src, {
      start: 5,
      end: src.length,
      indent: '  ',
      tree: true,
      anchors: true,
    });
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({ db: { host: 'localhost' }, replica: { host: 'localhost' } });
    const root = r.root as YamlMapNode;
    const db = root.pairs[0]!.value as YamlMapNode;
    const replica = root.pairs[1]!.value as YamlAliasNode;
    expect(db.anchor).toBe('db');
    expect(src.slice(db.range.start, db.range.end)).toBe('host: localhost');
    expect(replica.target).toBe(db);
    expect(src.slice(replica.range.start, replica.range.end)).toBe('*db');
  });

  it('supports multiline block scalar after newline anchor and flow-key anchors/aliases', () => {
    const src = [
      'text: &t',
      '  |',
      '  line1',
      '  line2',
      'copy: *t',
      'flow: { &k name: &v alice, other: { *k : *v } }',
      '',
    ].join('\n');
    const opts: YamlTreeOptions = { tree: true, anchors: true };
    const r: YamlTreeResult = parseYamlDocument(src, opts);
    expect(r.diagnostics).toEqual([]);
    expect(r.value).toEqual({
      text: 'line1\nline2\n',
      copy: 'line1\nline2\n',
      flow: { name: 'alice', other: { name: 'alice' } },
    });
  });

  it('handles cyclic and DAG sequence anchors used as mapping keys in linear time', () => {
    const cycSrc = 'a: &s [1, *s]\nb: { *s : 2 }\nc: { [2, *s] : 3 }\n';
    const cyc = parseYamlDocument(cycSrc, { tree: true, anchors: true });
    expect(cyc.diagnostics).toEqual([]);
    expect(cyc.value).toMatchObject({ b: { '1,': 2 }, c: { '2,1,': 3 } });

    const mutualSrc = 'a: &x [1, &y [2, *x]]\nb: { *x : 1, *y : 2 }\n';
    const mutual = parseYamlDocument(mutualSrc, { tree: true, anchors: true });
    expect(mutual.diagnostics).toEqual([]);
    expect((mutual.value as { b: Record<string, unknown> }).b).toEqual({ '1,2,': 1, '2,1,': 2 });

    const dagLines = ['l0: &l0 [1, 1]'];
    for (let i = 1; i <= 30; i++) dagLines.push(`l${i}: &l${i} [*l${i - 1}, *l${i - 1}]`);
    dagLines.push('map: { *l30 : ok }');
    const dag = parseYamlDocument(dagLines.join('\n'), { tree: true, anchors: true });
    expect(dag.diagnostics).toEqual([]);
    expect((dag.value as { map: Record<string, unknown> }).map).toEqual({
      [`1,1${','.repeat(30)}`]: 'ok',
    });
  });
});
