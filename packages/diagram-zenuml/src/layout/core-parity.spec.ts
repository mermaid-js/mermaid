import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { resolveEmoji } from '../emoji.ts';
import { zenuml } from '../plugin.ts';
import { parseZenuml } from '../parser/index.ts';
import cases from './core-parity.fixture.json' with { type: 'json' };
import { zenumlLayoutViolations } from './invariants.ts';
import { layoutZenuml } from './layout.ts';
import type { ZenumlLayout } from './types.ts';

/**
 * ZenUML parity set: what `@zenuml/core` 4.17.0 draws for each source, which is the renderer
 * `@mermaid-js/mermaid-zenuml` used in v12 ("v12 decides syntax"). The cases are
 * `core-parity.fixture.json`: the 38 side-by-side cases of the v13 evaluation, then documents
 * from ZenUML's own corpus, picked one or two per refusal cause (several participants on one
 * line, emoji, a line still being typed). `core` holds the participants, groups and the drawn
 * events in vertical order, read from `renderToSvg(source).geometry` of `@zenuml/core` 4.17.0.
 *
 * Two differences are normalised away on both sides, because v13 draws them on purpose:
 * a fragment guard is drawn as `[x]` (UML) where ZenUML draws `x` after the keyword, and an
 * argument list keeps the spaces the author wrote where ZenUML drops the ones after commas.
 * An async message to the sender itself is a self call on both sides.
 *
 * For each case the fixture records whether Core accepted the source without errors.
 */

/** The native AST omits the leading type that Core draws as a participant. */
const TYPED_ASSIGNMENT = 'zenuml-parity/cases/20-chained-and-args';

function normaliseEvent(event: string): string {
  // Both sides draw known `[name]` shortcodes as emoji; compare what is drawn.
  let e = resolveEmoji(event).replace(/\s+/g, ' ').trim();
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
    const title = f.customTitle ? f.tabLabel : f.guardLabel?.replace(/^\[(.*)\]$/s, '$1');
    rows.push([f.rect.y, `fragment ${f.fragment}${title ? ` ${title}` : ''}`]);
  }
  for (const r of layout.refs) rows.push([r.rect.y, `ref ${r.label}`]);
  for (const d of layout.dividers) rows.push([d.y, `divider ${d.label}`]);
  return rows.sort((a, b) => a[0] - b[0]).map(([, e]) => normaliseEvent(e));
}

const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });
const config = { zenuml: zenuml.configDefaults };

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
    expect(cases.length).toBeGreaterThanOrEqual(60);
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.map((c) => c.id)).toContain(TYPED_ASSIGNMENT);
  });

  it.each(cases)('$id', ({ id, source, core }) => {
    const got = drawn(source);
    expect(got.errors.length === 0, got.errors.join('\n')).toBe(core.accepts);
    expect(got.violations).toEqual([]);
    expect(got.groups).toEqual(core.groups);
    expect(got.events).toEqual(core.events.map(normaliseEvent));
    if (id === TYPED_ASSIGNMENT) {
      expect(core.participants).toEqual(['ReturnType', 'A', 'B']);
      expect(parseZenuml(source).model.participants.map((p) => p.id)).toEqual(['A', 'B']);
    }
    expect(got.participants).toEqual(core.participants);
  });
});
