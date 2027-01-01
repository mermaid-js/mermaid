import { beforeAll, describe, expect, it } from 'vitest';
import type { DiagramPlugin, Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile, pxProfile } from '@mermaid-js/core/layout';
import { tableMeasurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type ThemeSpec } from '@mermaid-js/core/theme';
import type { SequenceModel, SequenceStatement } from '../model.ts';
import { parseSequence } from '../parser/index.ts';
import { FIXTURES, act, frag, model, msg, note, p } from './fixtures.ts';
import { layoutSequence, type SequenceLayout } from './index.ts';
import { sequenceLayoutViolations } from './invariants.ts';
import { sequence as diagramPlugin } from '../plugin.ts';

/** The diagram's own theme table (D331), passed to `createTheme` as the pipeline does. */
const { theme: diagramTheme }: Pick<DiagramPlugin, 'id' | 'theme'> = diagramPlugin;

// Inputs from the #141 review and its config fuzz, each of which broke an invariant.

// `redux` carries v12 neo geometry, `classic` v12 classic (#194).
let spec: ThemeSpec;
let classicSpec: ThemeSpec;
beforeAll(async () => {
  spec = await loadTheme('redux');
  classicSpec = await loadTheme('classic');
});

function lay(
  m: SequenceModel,
  cell = false,
  sequence: Record<string, unknown> = {},
  warnings: Warning[] = [],
  theme: { classic?: boolean; vars?: Record<string, unknown> } = {}
): SequenceLayout {
  return layoutSequence(m, {
    config: { sequence } as ResolvedConfig,
    measurer: cell ? cellMeasurer : tableMeasurer,
    units: cell ? cellProfile() : pxProfile,
    theme: createTheme(theme.classic ? classicSpec : spec, {
      diagram: diagramTheme,
      themeVariables: theme.vars ?? {},
    }),
    warn: (w) => warnings.push(w),
  });
}

const violations = (
  m: SequenceModel,
  cell = false,
  sequence: Record<string, unknown> = {},
  theme: Parameters<typeof lay>[4] = {}
) => sequenceLayoutViolations(m, lay(m, cell, sequence, [], theme), { sequence });

describe('sequence layout, review regressions', () => {
  it('a box centred on a destroying message clears the row above', () => {
    for (const [cell, lines] of [
      [false, 6],
      [true, 4],
    ] as const) {
      const label = Array.from({ length: lines }, (_, i) => `l${i}`).join('<br>');
      const m = model(
        [p('A'), p('B', 'participant', { label, destroyedBy: 'm:B>A#d' })],
        [note('over', ['B'], 'n'), { ...msg('B', 'A', 'bye'), ast: 'm:B>A#d' }]
      );
      expect(violations(m, cell)).toEqual([]);
    }
    expect(violations(FIXTURES.lifecycle!, false, { height: 98 })).toEqual([]);
  });

  it('a frame holds a message label wider than its line', () => {
    const long = 'a very very long message label that is much wider than the span of the columns';
    const m = model([p('A'), p('B'), p('C')], [frag('loop', ['L', [msg('A', 'C', long)]])]);
    expect(violations(m)).toEqual([]);
    const l = lay(m);
    const [f] = l.fragments;
    expect(l.messages[0]!.label!.x).toBeGreaterThanOrEqual(f!.x);
  });

  it('a frame holds its title when the title cannot wrap', () => {
    const word = 'averyveryveryveryveryverylongunbreakabletitleword';
    const m = model([p('A'), p('B'), p('C')], [frag('loop', [word, [msg('A', 'B', 'x')]])]);
    expect(violations(m)).toEqual([]);
    expect(violations(m, true)).toEqual([]);
  });

  it('a frame holds a self loop that reaches past a narrow width', () => {
    const m = model([p('A'), p('B')], [frag('loop', ['', [msg('B', 'B', 'x')]])]);
    expect(violations(m, false, { width: 80 })).toEqual([]);
    expect(violations(m, false, { width: 58, wrap: true })).toEqual([]);
  });

  it('leaves out a statement naming an undeclared participant, with a warning', () => {
    const m = model(
      [p('A')],
      [
        { kind: 'autonumber', ast: 'st:n', visible: true },
        msg('A', 'Z', 'x'),
        note('over', ['A', 'Z'], 'n'),
        msg('A', 'A', 'numbered after the gap'),
      ]
    );
    const warnings: Warning[] = [];
    const l = lay(m, false, {}, warnings);
    expect(warnings.map((w) => [w.code, w.astIds])).toEqual([
      ['SEQUENCE_UNKNOWN_PARTICIPANT', [m.statements[1]!.ast]],
      ['SEQUENCE_UNKNOWN_PARTICIPANT', [m.statements[2]!.ast]],
    ]);
    // The left-out message still takes its number, as the participant v12 adds would.
    expect(l.messages.map((x) => x.number?.value)).toEqual([2]);
    expect(sequenceLayoutViolations(m, l, {})).toEqual([
      `${m.statements[1]!.ast} is not laid out`,
      `${m.statements[2]!.ast} is not laid out`,
    ]);
  });

  it('allows float error in the comparisons', () => {
    const cfg = {
      width: 52,
      activationWidth: 31,
      wrapPadding: 64,
      labelBoxWidth: 119,
      diagramMarginX: 19,
      diagramMarginY: 92,
      mirrorActors: false,
      wrap: true,
    };
    expect(violations(FIXTURES.lifecycle!, false, cfg)).toEqual([]);
  });

  it('a lifeline reaches past the tail of a short activation', () => {
    const m = model(
      [p('A'), p('B')],
      [msg('A', 'B', 'x', 'solid', { activation: 'activate' }), act('B', false)]
    );
    expect(violations(m, false, { boxMargin: 5, mirrorActors: false })).toEqual([]);
    expect(violations(m, false, { boxMargin: 5 })).toEqual([]);
  });

  it('`autonumber N` restarts the step at 1, as v12 does', () => {
    const m = model(
      [p('A'), p('B')],
      [
        { kind: 'autonumber', ast: 'st:1', start: 10, step: 5, visible: true },
        msg('A', 'B', '1'),
        { kind: 'autonumber', ast: 'st:2', start: 20, visible: true },
        msg('A', 'B', '2'),
        msg('A', 'B', '3'),
      ]
    );
    expect(lay(m).messages.map((x) => x.number?.value)).toEqual([10, 20, 21]);
  });

  it('a box with no visible member takes no room', () => {
    const plain = model([p('A')], [msg('A', 'A', 'x')]);
    const empty = { ...plain, boxes: [{ ast: 'box:0', label: 'Empty', participants: [] }] };
    expect(lay(empty).participants[0]!.top).toBe(lay(plain).participants[0]!.top);
    const hidden = model([p('A'), p('B', 'participant', { box: 0 })], [msg('A', 'A', 'x')], {
      boxes: [{ ast: 'box:0', label: 'Hidden', participants: ['B'] }],
    });
    const l = lay(hidden, false, { hideUnusedParticipants: true });
    expect([l.boxes.length, l.participants[0]!.top]).toEqual([0, lay(plain).participants[0]!.top]);
  });

  it('keeps every message label clear of the sequence number circles (#1337)', () => {
    // Self messages, both directions, reverse and two-headed arrows (the number moves to the
    // other end), one and two lines, a label as wide as its span.
    const texts = ['x', 'Self', 'a label as wide as the gap between them', 'two<br>lines'];
    const arrows = ['solid', 'dotted', 'solid_arrow_top_reverse', 'bidirectional_solid'] as const;
    const statements: SequenceStatement[] = [{ kind: 'autonumber', ast: 'st:n', visible: true }];
    for (const [from, to] of ['AB', 'BA', 'AA', 'BB'])
      for (const arrow of arrows)
        for (const text of texts) statements.push(msg(from!, to!, text, arrow));
    const m = model([p('A'), p('B')], statements);
    const configs = [
      {},
      { rightAngles: true },
      { messageAlign: 'left' },
      { messageAlign: 'right' },
      { wrap: true, width: 60 },
    ];
    const problems: string[] = [];
    for (const classic of [false, true])
      for (const sequence of configs) {
        const l = lay(m, false, sequence, [], { classic });
        expect(l.messages.filter((x) => x.number && x.label)).toHaveLength(64);
        const where = `${classic ? 'classic' : 'redux'} ${JSON.stringify(sequence)}`;
        for (const v of sequenceLayoutViolations(m, l, { sequence }))
          problems.push(`${where}: ${v}`);
      }
    expect(problems).toEqual([]);
    // A self label centred on its number sits 2 px above the circle (radius 12) on its line.
    const self = lay(m).messages.find((x) => x.from === 'A' && x.to === 'A')!;
    expect(self.y - self.label!.y - self.label!.height).toBeCloseTo(14, 6);
  });

  it('wraps a message between neighbouring participants inside their lifelines (#1239)', () => {
    // The two examples in #1239: a `:wrap` message, and `wrap: true` with each `messageAlign`.
    const debate = "John! Are you still debating about how you're doing? How long does it take??";
    const align = 'a message that is long enough to see the alignment and wrapping happen';
    const m = model(
      [p('Bob'), p('John'), p('A'), p('B')],
      [msg('Bob', 'John', debate, 'solid_cross', { wrap: true }), msg('A', 'B', align)]
    );
    for (const classic of [false, true])
      for (const messageAlign of ['center', 'left', 'right'])
        for (const sequence of [{ messageAlign }, { messageAlign, wrap: true }]) {
          expect(violations(m, false, sequence, { classic })).toEqual([]);
          const l = lay(m, false, sequence, [], { classic });
          const lines = (i: number) =>
            l.messages.find((x) => x.ast === m.statements[i]!.ast)!.label!.text.lines.length;
          // Both examples wrap: the check does not pass on a one-line label.
          expect(lines(0)).toBeGreaterThan(1);
          if (sequence.wrap) expect(lines(1)).toBeGreaterThan(1);
        }
  });

  it('a wrapped label between neighbours keeps its words whole when bars eat the span', () => {
    // A bar 340 px wide on B leaves the B->A line about 25 px: wrapped at that span less the
    // padding, the label broke into one glyph per line (#1337 review).
    const words = ['reply', 'with', 'several', 'words'];
    const m = model(
      [p('A'), p('B')],
      [act('B', true), msg('B', 'A', words.join(' '), 'solid', { wrap: true })]
    );
    for (const classic of [false, true]) {
      const sequence = { activationWidth: 340 };
      expect(violations(m, false, sequence, { classic })).toEqual([]);
      const l = lay(m, false, sequence, [], { classic });
      const label = l.messages[0]!.label!;
      const lines = label.text.lines.map((line) => line.map((r) => r.text).join(''));
      expect(lines).toEqual(words);
    }
  });

  it('a whole word wider than the room inside the lifelines stays on the line', () => {
    // A wide bar on B leaves room for less than `Acknowledged,` inside the padding, but the line
    // holds it: with every `messageAlign` the word stays between the lifelines.
    const m = model(
      [p('A'), p('B')],
      [
        act('B', true),
        msg('B', 'A', 'Acknowledged, processing everything', 'solid', { wrap: true }),
        msg('A', 'B', 'Acknowledged, processing everything', 'solid', { wrap: true }),
      ]
    );
    for (const classic of [false, true]) {
      // The bar width at which the word is wider than the line less the padding, not the line.
      const fits = (activationWidth: number): boolean => {
        const [back] = lay(m, false, { activationWidth }, [], { classic }).messages;
        const line = Math.abs(back!.startX - back!.stopX);
        return back!.label!.width > line - 20 && back!.label!.width <= line;
      };
      const activationWidth = [160, 180, 200, 220].find(fits);
      expect(activationWidth).toBeDefined();
      for (const messageAlign of ['left', 'center', 'right']) {
        const sequence = { activationWidth, messageAlign };
        expect(violations(m, false, sequence, { classic }), messageAlign).toEqual([]);
        const [back] = lay(m, false, sequence, [], { classic }).messages;
        expect(back!.label!.text.lines[0]!.map((r) => r.text).join('')).toBe('Acknowledged,');
      }
    }
  });

  it('keeps every message label above its line (#1337 review)', () => {
    // A large wrapPadding, a small message font and a square self message each put the last
    // baseline at or below the line, so the arrow struck through the text.
    const m = model(
      [p('A'), p('B')],
      [
        { kind: 'autonumber', ast: 'st:n', visible: false },
        msg('A', 'B', 'to B'),
        msg('B', 'A', 'two<br>lines', 'dotted'),
        msg('A', 'A', 'self'),
        msg('B', 'B', 'self<br>twice', 'solid_open'),
      ]
    );
    const configs = [
      { wrapPadding: 40 },
      { messageFontSize: 6 },
      { rightAngles: true },
      { rightAngles: true, messageFontSize: 8, wrapPadding: 30 },
      { wrap: true, wrapPadding: 60 },
    ];
    const problems: string[] = [];
    for (const classic of [false, true])
      for (const sequence of configs)
        for (const v of violations(m, false, sequence, { classic }))
          problems.push(`${classic ? 'classic' : 'redux'} ${JSON.stringify(sequence)}: ${v}`);
    expect(problems).toEqual([]);
  });

  it('checks wrapped labels when the top-level `wrap` or `sequence.wrap` is set', () => {
    // The layout wraps every message when either is set (#1337 review): so does the check.
    const m = model([p('A'), p('B')], [msg('A', 'B', 'a label that is long enough to wrap')]);
    const l = lay(m);
    const [first] = l.messages;
    const right = l.participants[1]!.lifeline.x;
    const label = { ...first!.label!, x: right - first!.label!.width / 2 };
    const broken: SequenceLayout = { ...l, messages: [{ ...first!, label }] };
    const crosses = `the wrapped label of message ${first!.ast} crosses a lifeline`;
    expect(sequenceLayoutViolations(m, broken, { wrap: true })).toContain(crosses);
    expect(sequenceLayoutViolations(m, broken, { sequence: { wrap: true } })).toContain(crosses);
    expect(sequenceLayoutViolations(m, broken, {})).not.toContain(crosses);
  });

  it('message ends stay on their columns when bars or wrapped boxes are wide', () => {
    expect(violations(FIXTURES.activations!, false, { activationWidth: 119, width: 40 })).toEqual(
      []
    );
    expect(violations(FIXTURES.messagesAndNotes!, false, { width: 0, wrap: true })).toEqual([]);
  });

  it('contains a wide fragment title and section label in cells when participants are boxed (#1427)', () => {
    const boxes = [
      { ast: 'box:0', label: 'One', participants: ['A'] },
      { ast: 'box:1', label: 'Two', participants: ['B'] },
    ];
    const parts = [p('A', 'participant', { box: 0 }), p('B', 'participant', { box: 1 })];
    const loopModel = model(
      parts,
      [frag('loop', ['loop **bold** _ital_', [msg('A', 'B', 'hi')]])],
      {
        boxes,
      }
    );
    const nestedModel = model(
      parts,
      [
        frag('opt', [
          'outer',
          [
            frag(
              'alt',
              ['alt **bold** _ital_', [msg('A', 'B', 'hi')]],
              ['else **bold** _ital_', [msg('B', 'A', 'ok')]]
            ),
          ],
        ]),
      ],
      { boxes }
    );
    const configs = [
      {},
      { wrap: true },
      { wrap: true, showSequenceNumbers: true, actorMargin: 80, boxMargin: 15, width: 120 },
    ];
    for (const m of [loopModel, nestedModel]) {
      for (const sequence of configs) {
        const l = lay(m, true, sequence);
        expect(sequenceLayoutViolations(m, l, { sequence }), JSON.stringify(sequence)).toEqual([]);
        // Box borders stay clear of every fragment title and section label.
        const borders = l.boxes.flatMap((b) => [b.x, b.x + b.width - 1]);
        for (const f of l.fragments) {
          const labels = [f.title, ...f.sections.map((s) => s.label)].filter(
            (x): x is NonNullable<typeof x> => x !== undefined
          );
          for (const lbl of labels)
            for (const c of borders)
              expect(c < lbl.x - 1 || c > lbl.x + lbl.width, `${f.ast} border ${c}`).toBe(true);
        }
      }
    }
  });

  it('keeps long message labels between boxed neighbours off box borders and lifelines in cells (#1427)', () => {
    const long = 'a long message label between boxed neighbours';
    const repro = model(
      [p('A', 'participant', { box: 0 }), p('B', 'participant', { box: 1 })],
      [frag('loop', ['loop **bold** _ital_', [msg('A', 'B', long)]])],
      {
        boxes: [
          { ast: 'box:0', label: 'One', participants: ['A'] },
          { ast: 'box:1', label: 'Two', participants: ['B'] },
        ],
      }
    );
    const withUnboxedNeighbours = model(
      [p('P0'), p('A', 'participant', { box: 0 }), p('B', 'participant', { box: 1 }), p('P3')],
      [msg('A', 'B', long)],
      {
        boxes: [
          { ast: 'box:0', label: 'One', participants: ['A'] },
          { ast: 'box:1', label: 'Two', participants: ['B'] },
        ],
      }
    );
    const wideBoxed = model(
      [
        p('P0', 'participant', { box: 0, label: 'alias **bold** _ital_' }),
        p('A', 'participant', { box: 1, label: 'alias **bold** _ital_' }),
        p('B', 'participant', { box: 2, label: 'alias **bold** _ital_' }),
      ],
      [msg('A', 'B', long)],
      {
        boxes: [
          { ast: 'box:0', label: 'Zero', participants: ['P0'] },
          { ast: 'box:1', label: 'One', participants: ['A'] },
          { ast: 'box:2', label: 'Two', participants: ['B'] },
        ],
      }
    );
    const configs = [
      {},
      { wrap: true },
      {
        wrap: true,
        messageAlign: 'left',
        showSequenceNumbers: true,
        actorMargin: 80,
        boxMargin: 15,
        width: 120,
      },
    ];
    for (const [name, m] of [
      ['repro', repro],
      ['withUnboxedNeighbours', withUnboxedNeighbours],
      ['wideBoxed', wideBoxed],
    ] as const) {
      for (const sequence of configs) {
        const l = lay(m, true, sequence);
        const tag = `${name} ${JSON.stringify(sequence)}`;
        expect(sequenceLayoutViolations(m, l, { sequence }), tag).toEqual([]);
        const lifelines = new Map(l.participants.map((part) => [part.id, part.lifeline.x]));
        const borders = l.boxes.flatMap((b) => [b.x, b.x + b.width - 1]);
        for (const message of l.messages) {
          const lbl = message.label!;
          const a = lifelines.get(message.from)!;
          const b = lifelines.get(message.to)!;
          const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
          const first = lbl.x;
          const last = lbl.x + lbl.width - 1;
          expect(first, `${tag}: left of lo`).toBeGreaterThan(lo);
          expect(last, `${tag}: right of hi`).toBeLessThan(hi);
          for (const c of borders)
            expect(c < first - 1 || c > last + 1, `${tag}: border ${c}`).toBe(true);
        }
      }
    }
  });

  it('starts the first frame, note or message below every name in the top row (mermaid-js/mermaid-v13#1680)', () => {
    // Under v12 classic geometry a symbol's name hangs below its box, which `sequence.height`
    // sizes: below 77 px the first row's content covered a stick figure's name.
    const firsts: [string, SequenceStatement][] = [
      ['frame', frag('alt', ['first case', [msg('S', 'B', 'place an order')]])],
      ['note', note('over', ['S'], 'a note')],
      ['message', msg('S', 'B', 'place an order')],
    ];
    for (const kind of ['actor', 'boundary', 'control', 'entity', 'database'] as const)
      for (const height of [30, 50, 65])
        for (const [what, first] of firsts) {
          const tag = `${kind}, height ${height}, ${what}`;
          const l = lay(
            model([p('S', kind, { label: 'Alice (customer account)' }), p('B')], [first]),
            false,
            { height },
            [],
            { classic: true }
          );
          const names = Math.max(
            ...l.participants.map((q) => q.top + q.labelY + q.label.height / 2)
          );
          const top = Math.min(
            ...l.fragments.map((f) => f.y),
            ...l.notes.map((n) => n.y),
            ...l.messages.flatMap((s) => (s.label ? [s.label.y] : []))
          );
          expect(top, tag).toBeGreaterThanOrEqual(names);
        }
  });

  it('makes no room for the name of a hidden or created participant in the top row (mermaid-js/mermaid#9102 review)', () => {
    const first = () => frag('alt', ['first case', [msg('B', 'C', 'go')]]);
    const top = (m: SequenceModel, sequence: Record<string, unknown> = {}): number =>
      lay(m, false, { height: 50, ...sequence }, [], { classic: true }).fragments[0]!.y;
    const alice = { label: 'Alice (customer account)' };
    const without = top(model([p('B'), p('C')], [first()]));
    const hidden = top(model([p('S', 'actor', alice), p('B'), p('C')], [first()]), {
      hideUnusedParticipants: true,
    });
    const created = top(
      model(
        [p('B'), p('C'), p('K', 'actor', { ...alice, createdBy: 'm:B>K#create' })],
        [first(), msg('B', 'K', 'make', 'solid', { ast: 'm:B>K#create' })]
      )
    );
    expect({ hidden, created }).toEqual({ hidden: without, created: without });
  });

  it('centres sequence numbers on the lifeline even with open activation bars (mermaid-js/mermaid-v13#1728, D924)', () => {
    const m = model(
      [p('U'), p('W'), p('A')],
      [
        { kind: 'autonumber', ast: 'st:n', visible: true },
        msg('U', 'W', 'open', 'solid', { activation: 'activate' }),
        msg('W', 'A', 'request'),
        act('W', true),
        msg('W', 'A', 'nested ltr'),
        msg('W', 'U', 'nested rtl'),
        msg('A', 'W', 'reverse to active', 'solid_arrow_top_reverse'),
        msg('W', 'W', 'self on active'),
        act('W', false),
        msg('W', 'U', 'page', 'dotted', { activation: 'deactivate' }),
      ]
    );
    const l = lay(m, false, {}, [], { classic: true });
    const lifeline = new Map(l.participants.map((part) => [part.id, part.lifeline.x]));
    expect(l.messages[0]!.number?.x).toBe(lifeline.get('U'));
    expect(l.messages[1]!.number?.x).toBe(lifeline.get('W'));
    expect(l.messages[2]!.number?.x).toBe(lifeline.get('W'));
    expect(l.messages[3]!.number?.x).toBe(lifeline.get('W'));
    expect(l.messages[4]!.number?.x).toBe(lifeline.get('W'));
    expect(l.messages[5]!.number?.x).toBe(lifeline.get('W'));
    expect(l.messages[6]!.number?.x).toBe(lifeline.get('W'));
  });

  it('aligns an activation bar top and bottom with its activating and deactivating messages (mermaid-js/mermaid-v13#1728, D924)', () => {
    const m = model(
      [p('U'), p('W')],
      [
        msg('U', 'W', 'open', 'solid', { activation: 'activate' }),
        msg('W', 'U', 'page', 'dotted', { activation: 'deactivate' }),
      ]
    );
    const l = lay(m, false, {}, [], { classic: true });
    const [open, close] = l.messages;
    const [bar] = l.activations;
    expect(bar!.y).toBe(open!.y);
    expect(bar!.y + bar!.height).toBe(close!.y);
  });

  it('restarts entry-active bars at each alt divider and ends branch-local bars there (#3950)', () => {
    const src = `sequenceDiagram
      actor Browser
      participant Sign Up Service
      participant User Service
      participant Kafka
      Browser ->>+ Sign Up Service: GET /sign_up
      Sign Up Service ->> Sign Up Service: Validate input
      alt invalid input
        Sign Up Service -->>- Browser: Error
      else valid input
        Sign Up Service ->>+ User Service: POST /users
        User Service --) Kafka: User Created Event Published
        User Service -->>- Sign Up Service: 201 Created (user)
        Sign Up Service -->>- Browser: 301 Redirect (Login page)
      end`;
    const parsed = parseSequence(src);
    expect(parsed.diagnostics).toEqual([]);
    for (const cell of [false, true]) {
      const l = lay(parsed.model, cell);
      expect(sequenceLayoutViolations(parsed.model, l, {})).toEqual([]);
      const divider = l.fragments[0]!.sections[0]!.y;
      const signup = l.activations.filter((a) => a.participant === 'Sign Up Service');
      const getMsg = l.messages[0]!;
      const errMsg = l.messages[2]!;
      const redirectMsg = l.messages[6]!;
      expect(signup).toHaveLength(2);
      expect([signup[0]!.y, signup[0]!.y + signup[0]!.height]).toEqual([getMsg.y, errMsg.y]);
      expect([signup[1]!.y, signup[1]!.y + signup[1]!.height]).toEqual([divider, redirectMsg.y]);
      expect(signup[1]!.ast).toBeUndefined();
    }
    // A bar opened inside one branch closes at the divider and does not leak into the next.
    const local = parseSequence(`sequenceDiagram
      alt first
        A->>+B: open
      else second
        A->>B: idle
      end`);
    const localLayout = lay(local.model);
    expect(sequenceLayoutViolations(local.model, localLayout, {})).toEqual([]);
    const bBars = localLayout.activations.filter((a) => a.participant === 'B');
    expect(bBars).toHaveLength(1);
    expect(bBars[0]!.y + bBars[0]!.height).toBe(localLayout.fragments[0]!.sections[0]!.y);
    // An entry-active bar left open through a branch stays continuous without splitting.
    const kept = model(
      [p('A'), p('B')],
      [
        act('B', true),
        frag('alt', ['a', [msg('B', 'A', 'stay')]], ['b', [msg('B', 'A', 'still')]]),
        act('B', false),
      ]
    );
    expect(lay(kept).activations.filter((a) => a.participant === 'B')).toHaveLength(1);
    // A reopened bar keeps its ast undefined so SVG data-ast stays unique, and stays unbroken
    // across later branches that do not close it.
    const three = model(
      [p('A'), p('B')],
      [
        act('B', true),
        frag(
          'alt',
          ['first', [act('B', false)]],
          ['second', [msg('B', 'A', 'keep')]],
          ['third', [act('B', false)]]
        ),
      ]
    );
    const threeLayout = lay(three);
    expect(sequenceLayoutViolations(three, threeLayout, {})).toEqual([]);
    const threeBars = threeLayout.activations.filter((a) => a.participant === 'B');
    expect(threeBars).toHaveLength(2);
    expect(threeBars[0]!.ast).toBeDefined();
    expect(threeBars[1]!.ast).toBeUndefined();
    expect(threeBars[1]!.y).toBe(threeLayout.fragments[0]!.sections[0]!.y);
    // Central-connection bars opened inside an alt branch do not materialize at the divider.
    const central = parseSequence(`sequenceDiagram
      alt Success
        C ()<<-->>() A: ok
      else Failure
        C ()-x() A: fail
      end`);
    expect(lay(central.model).activations).toEqual([]);
    // A short restored continuation keeps its top pinned to the divider.
    const shortRestored = parseSequence(`sequenceDiagram
      participant B
      activate B
      alt first
        deactivate B
      else
        deactivate B
      end`);
    const shortLayout = lay(shortRestored.model);
    const shortBars = shortLayout.activations.filter((a) => a.participant === 'B');
    expect(shortBars).toHaveLength(2);
    expect(shortBars[1]!.y).toBe(shortLayout.fragments[0]!.sections[0]!.y);
    expect(shortBars[1]!.height).toBeGreaterThanOrEqual(18);
    // A reopened bar created by a shorthand message preserves `message` while omitting `ast`.
    const withMsg = parseSequence(`sequenceDiagram
      A->>+B: req
      alt first
        B-->>-A: err
      else second
        B-->>-A: ok
      end`);
    const msgBars = lay(withMsg.model).activations.filter((a) => a.participant === 'B');
    expect(msgBars).toHaveLength(2);
    expect(msgBars[0]!.message).toBeDefined();
    expect(msgBars[1]!.message).toBe(msgBars[0]!.message);
    expect(msgBars[1]!.ast).toBeUndefined();
    // Nested alt reopening preserves logical identity so the enclosing alt does not split again.
    const nested = parseSequence(`sequenceDiagram
      participant B
      activate B
      alt outer1
        alt inner1
          deactivate B
        else inner2
          B->>B: keep
        end
      else outer2
        B->>B: still
      end
      deactivate B`);
    const nestedLayout = lay(nested.model);
    expect(sequenceLayoutViolations(nested.model, nestedLayout, {})).toEqual([]);
    expect(nestedLayout.activations.filter((a) => a.participant === 'B')).toHaveLength(2);
    // Deactivating a restored ordinary bar ignores a central-connection bar opened above it.
    const withCentral = parseSequence(`sequenceDiagram
      participant A
      participant B
      activate B
      alt first
        deactivate B
      else second
        A->>()B: central
        deactivate B
      end`);
    const centralLayout = lay(withCentral.model);
    expect(withCentral.diagnostics).toEqual([]);
    expect(sequenceLayoutViolations(withCentral.model, centralLayout, {})).toEqual([]);
    const centralBars = centralLayout.activations.filter((a) => a.participant === 'B');
    expect(centralBars).toHaveLength(2);
    expect(centralBars[1]!.y).toBe(centralLayout.fragments[0]!.sections[0]!.y);
    expect(centralBars[1]!.depth).toBe(0);
    expect(centralBars[1]!.message).toBeUndefined();
  });
});

describe('sequence layout, config fuzz', () => {
  const keys = [
    'actorMargin',
    'width',
    'height',
    'boxMargin',
    'boxTextMargin',
    'noteMargin',
    'activationWidth',
    'wrapPadding',
    'labelBoxWidth',
    'labelBoxHeight',
    'diagramMarginX',
    'diagramMarginY',
  ];
  it('holds the invariants for 200 seeded random configs', () => {
    let seed = 1;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const found = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const cfg: Record<string, unknown> = {};
      for (const k of keys) if (rnd() < 0.5) cfg[k] = Math.floor(rnd() * 120);
      if (rnd() < 0.3) cfg.mirrorActors = false;
      for (const k of ['rightAngles', 'wrap', 'hideUnusedParticipants'])
        if (rnd() < 0.3) cfg[k] = true;
      // Both geometry sets, and now and then a glyph band of any height (#194).
      const vars: Record<string, unknown> = {};
      if (rnd() < 0.3) vars.actorGlyphBand = Math.floor(rnd() * 100);
      const theme = { classic: i % 2 === 1, vars };
      for (const cell of [false, true])
        for (const [name, m] of Object.entries(FIXTURES))
          for (const v of violations(m, cell, cfg, theme))
            found.add(
              `${cell ? 'cell' : 'px'} ${name}: ${v} ${JSON.stringify({ ...cfg, ...theme })}`
            );
    }
    expect([...found].slice(0, 10)).toEqual([]);
  });
});
