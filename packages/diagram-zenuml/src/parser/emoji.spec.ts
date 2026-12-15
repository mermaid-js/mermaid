import { describe, expect, it } from 'vitest';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile, pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer, type MeasuredLabel } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { layoutZenuml } from '../layout/index.ts';
import { nightlyFixture } from '../mmd.fixtures.ts';
import { zenuml } from '../plugin.ts';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);
const errors = (body: string) =>
  parse(body)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });
const text = (box: MeasuredLabel | undefined) =>
  (box?.lines ?? []).map((line) => line.map((run) => run.text).join('')).join('\n');

function laidOut(body: string, units = pxProfile) {
  const source = body.startsWith('---') ? body : `zenuml\n${body}`;
  return layoutZenuml(parseZenuml(source).model, {
    config: { zenuml: zenuml.configDefaults },
    measurer: units.id === 'cell' ? cellMeasurer : tableMeasurer,
    theme,
    units,
    warn: () => undefined,
  });
}

/** ZenUML emoji (since 2026-04): `[rocket]Prod`, and `[name]` shortcodes in any text. */
describe('emoji', () => {
  it.each([
    '[rocket]Prod->[lock]Auth: go',
    '[rocket] Production\n[lock] Auth\nProduction->Auth: validate',
    '@Database [fire] HotDB\n<<service>> [lock] Auth\nAuth->HotDB: query',
    'group Backend {[database]DB [cache]Redis}\n[globe]Gateway->DB.query()',
    '[rocket] Prod #FF6600\n[lock] Auth #0747A6\nProd->Auth.validate()',
    '[rocket]A.[lock]auth().[fire]process()',
    'while([rocket] deploying) {\n  A->[database]B.check()\n  B-->A: [check] status\n}',
    'A.m() {\n  return [check] success\n}',
    'title [rocket] Deploy\n== [fire] Phase ==\n[lock]A->[database]B.save()',
  ])('accepts %j', (body) => {
    expect(errors(body)).toEqual([]);
  });

  // ZenUML rejects brackets anywhere a name does not follow, and inside `ref(...)`.
  it.each(['A.m()[0]', 'A->B: x\n[foo]', 'ref([lock] Shared, A, B)'])('rejects %j', (body) => {
    expect(errors(body)).not.toEqual([]);
  });

  it('keeps the emoji of a participant apart from its name', () => {
    const { model } = parse('[nosuch]C\n[rocket]Prod->[lock]Auth: go\n[fire]D');
    expect(model.participants.map((p) => [p.id, p.label, p.emoji])).toEqual([
      ['C', 'C', 'nosuch'],
      ['Prod', 'Prod', 'rocket'],
      ['Auth', 'Auth', 'lock'],
    ]);
    // After the first message a bare name is a self call; its shortcode stays in the method.
    expect(model.statements.at(-1)).toMatchObject({ kind: 'sync', method: '[fire]D' });
  });

  it('gives a participant no emoji from a self call or group of the same name', () => {
    const { model } = parse('A B D\nA->B: x\n[fire]D\ngroup [lock] A {}');
    expect(model.participants.map((p) => p.emoji)).toEqual([undefined, undefined, undefined]);
  });

  it('keeps leading return emoji while omitting preceding comments', () => {
    const { model } = parse('A.m() { return /* note */ [check] done }');
    expect(model.statements[0]).toMatchObject({
      statements: [{ kind: 'return', label: '[check] done' }],
    });
  });

  it('keeps the shortcode in method names and return values', () => {
    const { model } = parse('A.m() {\n  B.[fire]save()\n  return [check] done\n}');
    expect(model.statements[0]).toMatchObject({
      statements: [{ method: '[fire]save' }, { kind: 'return', label: '[check] done' }],
    });
  });

  it('draws known shortcodes as emoji and leaves unknown ones as written', () => {
    const layout = laidOut(
      '[rocket]Prod [nosuch]C\nProd->C.[fire]save()\nC->Prod: [check] ok [nosuch] x'
    );
    expect(layout.participants.map((p) => [p.emoji, text(p.labelBox)])).toEqual([
      ['🚀', 'Prod'],
      ['nosuch', 'C'],
    ]);
    expect(layout.messages.map((m) => text(m.labelBox))).toEqual(['🔥save()', '✅ ok [nosuch] x']);
  });

  it('keeps a creation target shortcode on the assigned lifeline', () => {
    const source = '@Starter U\nA.run() {\n  worker = new [rocket] Worker()\n}';
    const layout = laidOut(source, cellProfile());
    const { model } = parse(source);
    expect(model.participants.find((p) => p.id === 'worker:Worker')).toMatchObject({
      emoji: 'rocket',
      label: 'worker:Worker',
    });
    expect(model.statements[0]).toMatchObject({
      statements: [{ kind: 'create', to: 'worker:Worker' }],
    });
    expect(laidOut(source).messages[1]).toMatchObject({
      from: 'A',
      to: 'A',
      kind: 'sync',
      label: '[rocket] Worker()',
    });
    expect(layout.participants.map((p) => [p.id, p.emoji, text(p.labelBox)])).toEqual([
      ['U', undefined, 'U'],
      ['A', undefined, 'A'],
      ['worker:Worker', undefined, '🚀 worker:Worker'],
    ]);
    expect(layout.messages.find((m) => m.kind === 'create')).toMatchObject({
      to: 'worker:Worker',
      label: 'new Worker()',
    });
    const ordinary = laidOut('@Starter U\nA.run() {\n  worker = new Worker()\n}');
    expect(ordinary.messages.find((m) => m.kind === 'create')).toMatchObject({
      to: 'worker:Worker',
      label: '«create»',
    });
  });

  it('draws the emoji of a group before its name', () => {
    const layout = laidOut(nightlyFixture('core-syntax'));
    expect(text(layout.groups[0]?.labelBox)).toBe('🚀 Backend');
  });

  it('preserves leading shortcodes in unquoted fragment labels', () => {
    expect(parse('section [rocket] Deploy { A.m() }').model.statements[0]).toMatchObject({
      kind: 'fragment',
      label: '[rocket] Deploy',
    });
  });

  it('does not read the guard brackets of a fragment as a shortcode', () => {
    const layout = laidOut('if(x) {\n  A.m()\n}');
    expect(text(layout.fragments[0]?.guardBox)).toBe('[x]');
  });
});

it('requires an arrow after an annotated return sender at EOF', () => {
  expect(errors('A.m()\n@return A')).toEqual([
    'Expected `->` or `-->` in `@return` message, got the end of the text.',
  ]);
  expect(errors('A.m()\n@return A->B: ok')).toEqual([]);
});
