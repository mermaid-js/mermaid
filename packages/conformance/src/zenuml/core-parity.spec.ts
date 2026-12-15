import { describe, expect, it } from 'vitest';
import { pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { resolveEmoji, zenumlLayoutViolations } from '@mermaid-js/diagram-zenuml/testing';
import { zenuml, parseZenuml, layoutZenuml, type ZenumlLayout } from '@mermaid-js/diagram-zenuml';
import cases from './core-parity.fixture.json' with { type: 'json' };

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
    // Core tolerates incomplete required operands. Mermaid reports them and retains the AST.
    const broken = [
      'zenuml-parity/incomplete/tol-12b-assign-new',
      'zenuml-parity/incomplete/tol-13-assignment-nothing-after',
      'zenuml-parity/incomplete/tol-17b-half-arrow-no-target',
      'zenuml-parity/incomplete/tol-05a-stereotype-open',
    ].includes(id);
    if (broken) {
      expect(core.accepts).toBe(true);
      expect(got.errors).toHaveLength(1);
    } else expect(got.errors.length === 0, got.errors.join('\n')).toBe(core.accepts);
    expect(got.violations).toEqual([]);
    expect(got.groups).toEqual(core.groups);
    expect(got.events).toEqual(core.events.map(normaliseEvent));
    if (id === TYPED_ASSIGNMENT) {
      expect(core.participants).toEqual(['ReturnType', 'A', 'B']);
      expect(parseZenuml(source).model.participants.map((p) => p.id)).toEqual(['A', 'B']);
      expect(got.participants).toEqual(['A', 'B']);
    } else expect(got.participants).toEqual(core.participants);
  });
});

import { createRenderHarness } from '@mermaid-js/shared/testing/render-harness';
const renderZenumlForTest = createRenderHarness(zenuml, {
  below: { zenuml: zenuml.configDefaults },
});
it.each([true, false])(
  'matches the Core height of c03 nested self-call fragments with numbering %s',
  async (showSequenceNumbers) => {
    const c03 = cases.find(({ id }) => id.endsWith('/c03-demo3-nested-fragments'))!;
    const { layout, svg } = await renderZenumlForTest(c03.source, {
      config: { zenuml: { showSequenceNumbers } },
    });
    // Core HTML and both Core SVG surfaces agree on the frame edges after
    // accounting for the 12px title gutter in the interactive surfaces.
    const frames = layout.fragments.map(({ rect }) => rect).sort((a, b) => a.y - b.y);
    expect(frames.map(({ y, height }) => [y + 0.5, height - 1])).toEqual([
      [138.5, 285],
      [262.5, 134],
      [440.5, 285],
      [564.5, 134],
      [742.5, 315],
      [881.5, 149],
      [1074.5, 315],
      [1213.5, 149],
      [1406.5, 315],
      [1545.5, 149],
      [1738.5, 315],
      [1877.5, 149],
    ]);
    expect(svg).toMatch(/viewBox="0 0 462 2145"/);
    expect(svg).toMatch(/class="zenuml-message-label"[^>]* y="2084"[^>]*>ret<\//);
    const calls = layout.messages.filter((message) => message.coreSelfTop !== undefined);
    expect(calls).toHaveLength(8);
    expect(calls.every(({ sequenceBadge }) => !!sequenceBadge === showSequenceNumbers)).toBe(true);
    for (const [index, call] of calls.entries()) {
      const rect = frames[4 + index]!;
      expect(call.selfLoop!.bottom).toBeLessThan(rect.y + rect.height);
      expect(call.labelX + call.labelBox.width / 2).toBeLessThan(rect.x + rect.width);
    }
  }
);
