import { describe, expect, it } from 'vitest';
import { parseGitGraph } from './index.ts';

/** `click commit|branch|tag <name> "<url>" ["tooltip"] [target]` (mermaid-js/mermaid#5599). */
const GRAPH = 'gitGraph\ncommit id:"A" tag:"v1"\nbranch dev\ncommit id:"B"\n';
const parse = (statements: string) => parseGitGraph(GRAPH + statements);
const links = (statements: string) => parse(statements).model.links;
const codes = (src: string) => parseGitGraph(src).diagnostics.map((d) => `${d.severity} ${d.code}`);

describe('gitGraph click statements', () => {
  it('links a commit, a branch and a tag', () => {
    const { model, diagnostics } = parse(
      'click commit "A" "https://a.example"\nclick branch dev "https://b.example"\nclick tag "v1" "https://c.example"'
    );
    expect(diagnostics).toEqual([]);
    expect(model.links).toEqual([
      { kind: 'commit', name: 'A', href: 'https://a.example', astId: 'cl:commit:A#1' },
      { kind: 'branch', name: 'dev', href: 'https://b.example', astId: 'cl:branch:dev#1' },
      { kind: 'tag', name: 'v1', href: 'https://c.example', astId: 'cl:tag:v1#1' },
    ]);
  });

  it('has no links without a click', () => {
    expect(links('')).toEqual([]);
  });

  it.each(['_self', '_blank', '_parent', '_top'])('reads the target %s, bare or quoted', (t) => {
    const link = { kind: 'commit', name: 'A', href: '/a', target: t };
    expect(links(`click commit "A" "/a" ${t}`)).toMatchObject([link]);
    expect(links(`click commit "A" "/a" "Tip" ${t}`)).toMatchObject([{ ...link, tooltip: 'Tip' }]);
    expect(links(`click commit "A" "/a" "Tip" "${t}"`)).toMatchObject([
      { ...link, tooltip: 'Tip' },
    ]);
  });

  it('takes a bare or quoted name', () => {
    expect(links('click commit A "/a"')).toMatchObject([{ name: 'A' }]);
    expect(links('click tag v1 "/a"')).toMatchObject([{ name: 'v1' }]);
    expect(links('click branch "dev" "/a"')).toMatchObject([{ name: 'dev' }]);
  });

  it('keeps commits, branches and tags of one name apart', () => {
    const { model } = parseGitGraph(
      'gitGraph\ncommit\nbranch x\ncommit id:"x" tag:"x"\nclick commit x "/c"\nclick branch x "/b"\nclick tag x "/t"'
    );
    expect(model.links.map((l) => [l.kind, l.href])).toEqual([
      ['commit', '/c'],
      ['branch', '/b'],
      ['tag', '/t'],
    ]);
  });

  it('lets the last click on an element win', () => {
    expect(links('click commit A "/1" "Tip" _blank\nclick commit A "/2"')).toEqual([
      { kind: 'commit', name: 'A', href: '/2', astId: 'cl:commit:A#2' },
    ]);
  });

  it('may come before the element it links', () => {
    const src = 'gitGraph\nclick commit "later" "/l"\nclick branch main "/m"\ncommit id:"later"';
    expect(codes(src)).toEqual([]);
    expect(parseGitGraph(src).model.links).toHaveLength(2);
  });

  it('warns about an element the graph does not have, and draws the rest', () => {
    const { model, diagnostics } = parse('click commit "nope" "/a"\nclick branch v1 "/b"');
    expect(diagnostics.map((d) => [d.severity, d.code])).toEqual([
      ['warning', 'GIT_CLICK_UNKNOWN'],
      ['warning', 'GIT_CLICK_UNKNOWN'],
    ]);
    expect(diagnostics[0]?.message).toContain('`nope`');
    expect(model.links).toEqual([]);
    expect(model.commits).toHaveLength(2);
  });

  it.each([
    ['no kind', 'click "A" "/a"'],
    ['no name', 'click commit "/a"'],
    ['no URL', 'click commit A'],
    ['a bare URL', 'click commit A https://a.example'],
    ['two targets', 'click commit A "/a" _blank _self'],
    ['another bare target', 'click commit A "/a" window'],
    ['a callback', 'click commit A call go()'],
  ])('rejects %s', (_what, statement) => {
    expect(codes(`${GRAPH}${statement}`)).toContainEqual(expect.stringMatching(/^error /));
    expect(links(statement)).toEqual([]);
  });

  it.each([
    ['click commit', /write the commit id after `click commit`/],
    ['click tag', /write the tag after `click tag`/],
    ['click branch', /write the branch name after `click branch`/],
    ['click commit A,B "/a"', /character `,`; quote a name/],
    ['click branch héé "/a"', /character `éé`; quote a name/],
    ['click tag é "/a"', /character `é`; quote a name/],
    ['click commit A /a', /character `\/`; put the URL in quotes/],
  ])('says what is wrong with `%s`', (statement, message) => {
    const [first, ...more] = parse(statement).diagnostics;
    expect(first?.message).toMatch(message);
    expect(more).toEqual([]);
  });

  it('keeps the new words as branch names, as mermaid 12 read them', () => {
    for (const name of ['click', 'tag', '_blank', '_self', 'clicks', 'tag-1', '_blank2']) {
      const src = `gitGraph\ncommit\nbranch ${name}\ncommit\ncheckout main\ncommit\nswitch ${name}\ncheckout main\nmerge ${name}\nclick branch ${name} "/x"`;
      const { model, diagnostics } = parseGitGraph(src);
      expect(diagnostics, name).toEqual([]);
      expect(model.branches.map((b) => b.name)).toEqual(['main', name]);
      expect(model.links).toMatchObject([{ kind: 'branch', name }]);
    }
  });

  it('gives the statement an AST node and its names a symbol', () => {
    const src = `${GRAPH}click commit "A" "/a" "Tip" _blank\nclick branch dev "/b"\nclick tag v1 "/c"`;
    const r = parseGitGraph(src);
    const node = r.ast.children.find((n) => n.type === 'Click')!;
    expect(node).toMatchObject({ id: 'cl:commit:A#1', kind: 'commit', name: { value: 'A' } });
    expect(src.slice(node.range.start, node.range.end)).toBe('click commit "A" "/a" "Tip" _blank');
    const at = src.indexOf('click');
    expect(
      r.symbols.filter((s) => s.range.start > at).map((s) => `${s.kind} ${s.name} ${s.role}`)
    ).toEqual(['commit A ref', 'branch dev ref']);
  });
});
