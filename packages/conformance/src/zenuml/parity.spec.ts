import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { layoutZenuml, parseZenuml, zenuml, type ZenumlLayout } from '@mermaid-js/diagram-zenuml';
import { zenumlLayoutViolations } from '@mermaid-js/diagram-zenuml/testing';
import { corpusJson } from '../corpus.ts';

/**
 * ZenUML parity set: what `@zenuml/core` 4.17.0 draws for each source, which is the renderer
 * `@mermaid-js/mermaid-zenuml` used in v12 ("v12 decides syntax"). The cases are
 * `corpus/zenuml-parity.json`: the 38 side-by-side cases of the v13 evaluation, then documents
 * from ZenUML's own corpus, picked one or two per refusal cause (several participants on one
 * line, emoji, a line still being typed). `core` holds the participants, groups and the drawn
 * events in vertical order, read from `renderToSvg(source).geometry` of `@zenuml/core` 4.17.0.
 *
 * Two differences are normalised away on both sides, because v13 draws them on purpose:
 * a fragment guard is drawn as `[x]` (UML) where ZenUML draws `x` after the keyword, and an
 * argument list keeps the spaces the author wrote where ZenUML drops the ones after commas.
 * An async message to the sender itself is a self call on both sides.
 */
interface Case {
  readonly id: string;
  readonly name: string;
  readonly source: string;
  readonly core: {
    /** Whether `@zenuml/core`'s parser accepts the source without an error. */
    readonly accepts: boolean;
    readonly participants: readonly string[];
    readonly groups: readonly (readonly [string, readonly string[]])[];
    readonly events: readonly string[];
  };
}

const CASES = corpusJson<Case>('zenuml-parity.json');

/**
 * Cases where v13 still draws something else than ZenUML, by id, with the reason. A fix removes
 * its entries: the spec fails while an entry is listed for a case that now matches.
 */
const KNOWN: Readonly<Record<string, string>> = {
  'zenuml-parity/cases/04-new-twice':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline.',
  'zenuml-parity/cases/09-return-values':
    'An assignment whose block ends in an explicit return gets no return arrow for the assignment.',
  'zenuml-parity/cases/14-critical-section-ref':
    '`ref(Shared, B)` adds a participant `Shared` and draws the ref box without a title; ZenUML titles the box `Shared`.',
  'zenuml-parity/cases/20-chained-and-args':
    'A typed assignment (`T x = A.m()`) labels the return `T x`; ZenUML labels it `x` and also adds `T` as a participant.',
  'zenuml-parity/cases/23-multi-on-line':
    'Several participants on one line (`A B C`, `group { A B }`) are refused.',
  'zenuml-parity/cases/24-bare-self-block':
    'A bare self call (`doWork` or `doWork {` inside a block) is refused or read as a participant.',
  'zenuml-parity/cases/25-emoji': 'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/cases/26-incomplete':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/cases/c01-smoke':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline. A typed assignment (`T x = A.m()`) labels the return `T x`; ZenUML labels it `x` and also adds `T` as a participant. A quoted return value keeps its quotes; ZenUML draws the text inside them.',
  'zenuml-parity/cases/c02-order-service':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline.',
  'zenuml-parity/cases/c04-async-2':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/cases/c06-nested-outbound':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/cases/c09-defect-406':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/cases/c10-return-after-block':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/cases/c11-repro-creation-in-try':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline.',
  'zenuml-parity/cases/c12-fragments-return':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/ordinary/async-3':
    'Several participants on one line (`A B C`, `group { A B }`) are refused.',
  'zenuml-parity/ordinary/repro-unnamed-group':
    'Several participants on one line (`A B C`, `group { A B }`) are refused.',
  'zenuml-parity/ordinary/fragment-issue':
    'Several participants on one line (`A B C`, `group { A B }`) are refused.',
  'zenuml-parity/ordinary/interaction':
    'A bare self call (`doWork` or `doWork {` inside a block) is refused or read as a participant.',
  'zenuml-parity/ordinary/method-chain-flattening': 'A chained call (`A.m1.m2`) is refused.',
  'zenuml-parity/ordinary/return-assign-ltr':
    'Several participants on one line (`A B C`, `group { A B }`) are refused.',
  'zenuml-parity/ordinary/creation-return':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline.',
  'zenuml-parity/ordinary/creation-rtl':
    'An assigned creation (`b = new B()`) names the participant `B`; ZenUML names it `b:B`, so two creations of one type share a lifeline.',
  'zenuml-parity/ordinary/repro-assign-return':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`. An assignment whose block ends in an explicit return gets no return arrow for the assignment.',
  'zenuml-parity/ordinary/nested-sync':
    'A call written without parentheses (`A.m`) is drawn as `m()`; ZenUML draws `m`.',
  'zenuml-parity/ordinary/tol-28i-ref-multi-line-closed':
    '`ref(Shared, B)` adds a participant `Shared` and draws the ref box without a title; ZenUML titles the box `Shared`.',
  'zenuml-parity/ordinary/tol-02-title-no-text':
    'A bare `title` line is read as a participant named `title`.',
  'zenuml-parity/ordinary/repro-return-after-creation':
    'A quoted return value keeps its quotes; ZenUML draws the text inside them.',
  'zenuml-parity/emoji/emoji-participant':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-multi-participants':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-with-type': 'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-sync-call': 'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-async-return':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-group-case':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-method-name':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-loop-condition':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-color': 'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-title': 'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-divider-case':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/emoji/emoji-creation-simple':
    'Emoji participants and labels (`[rocket]A`) are refused.',
  'zenuml-parity/incomplete/malformed-half-arrow':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/malformed-if-unclosed-paren':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-03c-group-unclosed':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-10a-bare-par':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-12b-assign-new':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-13-assignment-nothing-after':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-14b-target-dot-no-method':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-17b-half-arrow-no-target':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-22a-if-no-body':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-22b-if-no-body-siblings':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-28b-if-partial-condition':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
  'zenuml-parity/incomplete/tol-05a-stereotype-open':
    'A line still being typed is refused; ZenUML draws the rest of the diagram.',
};

function normaliseEvent(event: string): string {
  let e = event.replace(/\s+/g, ' ').trim();
  const asyncSelf = /^async (\S+)->(\S+) (.*)$/.exec(e);
  if (asyncSelf && asyncSelf[1] === asyncSelf[2]) e = `self ${asyncSelf[1]} ${asyncSelf[3]}`;
  if (/^(call|self) /.test(e)) e = e.replace(/\s*,\s*/g, ',');
  return e.trim();
}

function events(layout: ZenumlLayout): string[] {
  const label = new Map(
    layout.participants.map((p) => [p.id, p.isImplicitStarter ? p.id : p.label])
  );
  const name = (id: string) => label.get(id) ?? id;
  const rows: [number, string][] = [];
  for (const m of layout.messages) {
    const from = name(m.from);
    const to = name(m.to);
    if (m.kind === 'return') rows.push([m.y, `return ${from}->${to} ${m.label}`]);
    else if (m.kind === 'create') rows.push([m.y, `create ${from}->${to}`]);
    else if (m.from === m.to) rows.push([m.y, `self ${from} ${m.label}`]);
    else rows.push([m.y, `${m.kind === 'async' ? 'async' : 'call'} ${from}->${to} ${m.label}`]);
  }
  for (const f of layout.fragments) {
    const guard = f.guardLabel?.replace(/^\[(.*)\]$/s, '$1');
    rows.push([f.rect.y, `fragment ${f.fragment}${guard ? ` ${guard}` : ''}`]);
  }
  for (const r of layout.refs) rows.push([r.rect.y, `ref ${r.label}`]);
  for (const d of layout.dividers) rows.push([d.y, `divider ${d.label}`]);
  return rows.sort((a, b) => a[0] - b[0]).map(([, e]) => normaliseEvent(e));
}

const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });
const config = { ...zenuml.configDefaults };

function drawn(source: string) {
  const parsed = parseZenuml(source);
  const errors = parsed.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);
  const layout = layoutZenuml(parsed.model, {
    config,
    measurer: tableMeasurer,
    theme,
    units: pxProfile,
    warn: () => undefined,
  });
  return {
    errors,
    violations: zenumlLayoutViolations(parsed.model, layout, config),
    participants: layout.participants.filter((p) => !p.isImplicitStarter).map((p) => p.label),
    groups: layout.groups.map((g) => [g.label ?? '', g.participants.map((id) => id)]),
    events: events(layout),
  };
}

describe('zenuml parity with @zenuml/core 4.17.0', () => {
  it('has the curated cases, each with a unique id', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(60);
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const id of Object.keys(KNOWN)) expect(CASES.map((c) => c.id)).toContain(id);
  });

  it.each(CASES)('$id', ({ id, source, core }) => {
    const got = drawn(source);
    const same = {
      errors: core.accepts ? [] : got.errors,
      violations: [],
      participants: core.participants,
      groups: core.groups,
      events: core.events,
    };
    if (KNOWN[id] === undefined) {
      expect(got).toEqual(same);
    } else {
      expect(got, `${id} matches ZenUML now: remove it from KNOWN`).not.toEqual(same);
    }
  });
});
