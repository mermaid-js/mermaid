import { DEFAULT_LIMITS } from '@mermaid-js/core/limits';
import { describe, expect, it } from 'vitest';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile, pxProfile, type UnitProfile } from '@mermaid-js/core/layout';
import { tableMeasurer, type Measurer } from '@mermaid-js/core/text';
import { createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import {
  testConfig,
  testRenderContext,
  selfLaidOut,
} from '@mermaid-js/shared/testing/test-context';
import { IMPLICIT_STARTER } from '../model.ts';
import { parseZenuml } from '../parser/index.ts';
import { zenuml } from '../plugin.ts';
import { zenumlLayoutViolations } from './invariants.ts';
import { layoutZenuml, type ZenumlLayout } from './index.ts';

async function runLayout(
  src: string,
  options: {
    readonly missingOpener?: true;
    readonly workLimit?: number;
    readonly units?: UnitProfile;
    readonly measurer?: Measurer;
    readonly config?: Readonly<Record<string, unknown>>;
    readonly theme?: ThemeName;
  } = {}
): Promise<{ layout: ZenumlLayout; violations: string[] }> {
  const { model, diagnostics } = parseZenuml(src);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (options.missingOpener) {
    expect(errors.map((e) => e.code)).toEqual(['ZENUML_PARSE']);
    expect(errors[0]?.message).toContain('to open a block');
  } else expect(errors).toEqual([]);
  const cfg = testConfig(
    'zenuml',
    undefined,
    { ...(options.theme ? { theme: options.theme } : {}), ...options.config },
    () => {},
    { zenuml: zenuml.configDefaults }
  );
  const theme = createTheme(await loadTheme(options.theme ?? 'redux-color'), {
    diagram: zenuml.theme,
  });
  const baseCtx = testRenderContext(cfg, theme, {
    warn: () => {},
    layout: selfLaidOut('zenuml'),
    measurer: options.measurer ?? tableMeasurer,
  });
  const ctx = {
    ...baseCtx,
    limits: { ...DEFAULT_LIMITS, maxLayoutWork: options.workLimit ?? DEFAULT_LIMITS.maxLayoutWork },
    units: options.units ?? pxProfile,
  };
  const layout = layoutZenuml(model, ctx);
  const violations = zenumlLayoutViolations(model, layout, options.config);
  return { layout, violations };
}

const BASIC_FIXTURE = `---
description: Basic ZenUML sequence diagram
---
zenuml
  A.method() {
  if(x) {
    B.method() {
      selfCall() { return X }
    }
  }
  }`;

const FULL_DEMO = `zenuml
  title BookLibService Borrow
  @Actor User
  group Core {
    BookLibService
    @Database BookRepository #E0F7FA
  }
  @Cloud Receipt
  // Borrow a book
  BookLibService.Borrow(id) {
    UserObj = Session.GetUser()
    if(UserObj.isActive) {
      try {
        BookRepository.Update(id, onLoan, UserObj)
        receipt = new Receipt(id, dueDate) {
          init()
        }
      } catch (BookNotFoundException) {
        ErrorService->User: notify failure
      } finally {
        Connection.close()
      }
    } else if (UserObj.isGuest) {
      GuestService.deny()
    } else {
      AuditService.log()
    }
    == Summary ==
    ref ("Receipt generation", BookLibService, Receipt)
    return receipt
  }`;

describe('layoutZenuml', () => {
  it('lays out basic-zen-uml-diagram.mmd with zero invariant violations in px and cell modes', async () => {
    const px = await runLayout(BASIC_FIXTURE);
    expect(px.violations).toEqual([]);
    expect(px.layout.units).toBe('px');
    expect(px.layout.participants.map((p) => p.id)).toEqual([IMPLICIT_STARTER, 'A', 'B']);
    expect(px.layout.participants[0]!.isImplicitStarter).toBe(true);
    expect(px.layout.fragments).toHaveLength(1);
    expect(px.layout.fragments[0]!.fragment).toBe('alt');
    expect(px.layout.fragments[0]!.guardLabel).toBe('[x]');
    expect(px.layout.messages.some((m) => m.selfLoop !== undefined)).toBe(true);
    expect(px.layout.activations.length).toBeGreaterThanOrEqual(3);

    const cell = await runLayout(BASIC_FIXTURE, {
      units: cellProfile(),
      measurer: cellMeasurer,
    });
    expect(cell.violations).toEqual([]);
    expect(cell.layout.units).toBe('cell');
    expect(cell.layout.participants.map((p) => p.id)).toEqual([IMPLICIT_STARTER, 'A', 'B']);
  });

  it('places a sync arrow at the near edge of its target activation', async () => {
    const { layout } = await runLayout('zenuml\nA->B.m() {\n  C.n()\n}');
    const first = layout.messages[0]!;
    const target = layout.participants.find((participant) => participant.id === 'B')!;
    const activation = layout.activations.find((item) => item.participant === 'B')!;
    expect(target.centerX - first.toX).toBe(7);
    expect(first.toX).toBe(activation.rect.x);
    expect(first.y - activation.rect.y).toBe(1.5);
  });

  it('lays out implicit assignment returns labelled with the variable name', async () => {
    const src = `zenuml
      @Starter Client
      res = Service.compute(42)
      String typed = Service.format(res)`;
    const { layout, violations } = await runLayout(src);
    expect(violations).toEqual([]);
    expect(layout.participants.map((p) => p.id)).toEqual(['Client', 'Service']);
    expect(layout.participants[0]!.isImplicitStarter).toBe(false);
    expect(layout.messages).toHaveLength(4);
    expect(layout.messages[0]).toMatchObject({
      kind: 'sync',
      from: 'Client',
      to: 'Service',
      label: 'compute(42)',
      dashed: false,
      arrowHead: 'filled',
    });
    expect(layout.messages[1]).toMatchObject({
      kind: 'return',
      from: 'Service',
      to: 'Client',
      label: 'res',
      dashed: true,
      arrowHead: 'open',
      implicitReturn: true,
    });
    expect(layout.messages[3]).toMatchObject({
      kind: 'return',
      from: 'Service',
      to: 'Client',
      label: 'typed',
      dashed: true,
      arrowHead: 'open',
      implicitReturn: true,
    });
  });

  it('places created participants at their creation row and stops the create arrow on the box edge', async () => {
    const src = `zenuml
      @Starter Client
      Client.start() {
        obj = new Worker(1) {
          boot()
        }
      }`;
    const { layout, violations } = await runLayout(src);
    expect(violations).toEqual([]);
    const worker = layout.participants.find((p) => p.id === 'obj:Worker')!;
    const client = layout.participants.find((p) => p.id === 'Client')!;
    expect(worker.createdY).toBeDefined();
    expect(worker.topY).toBe(worker.createdY);
    expect(worker.topY).toBeGreaterThan(client.topY);
    expect(worker.lifelineTopY).toBe(worker.topY + worker.height);

    const createMsg = layout.messages.find((m) => m.kind === 'create')!;
    expect(createMsg.toX).toBe(worker.x);
    expect(createMsg.y).toBeGreaterThanOrEqual(worker.topY);
    expect(createMsg.y).toBeLessThanOrEqual(worker.topY + worker.height);
  });

  it.each([
    ['{ C.init() }', 16],
    ['{}', 12],
    ['', 12],
  ] as const)(
    'reserves assignment return space after a creation with body %s',
    async (body, height) => {
      const source = (assignment: string): string => `zenuml
      A.run() {
        ${assignment}new B() ${body}
        D.after()
      }`;
      const { layout: assigned } = await runLayout(source('B b = '));
      const { layout: bare } = await runLayout(source(''));
      const followingY = (layout: ZenumlLayout): number =>
        layout.messages.find((message) => message.label === 'after()')!.y;
      expect(followingY(assigned) - followingY(bare)).toBe(height);
      expect(assigned.bounds.height - bare.bounds.height).toBe(height);
      const synthetic = assigned.messages.find((message) => message.implicitReturn)!;
      const created = assigned.activations.find((activation) => activation.participant === 'b:B')!;
      expect(synthetic.y).toBe(created.rect.y + created.rect.height - 2);
    }
  );

  it('lays out an empty constructor body like a creation without a body', async () => {
    const source = (body: string): string => `zenuml
      A.run() {
        B b = new B() ${body}
        D.after()
      }`;
    const { layout: empty } = await runLayout(source('{}'));
    const { layout: plain } = await runLayout(source(''));
    expect(empty.bounds.height).toBe(plain.bounds.height);
    expect(empty.messages.map(({ y }) => y)).toEqual(plain.messages.map(({ y }) => y));
  });

  it('collapses a self return only when it closes an occurrence', async () => {
    const source = (tail: string): string => `zenuml
      A.run() {
        self() {
          return X
          ${tail}
        }
        B.after()
      }`;
    const { layout: last } = await runLayout(source(''));
    const { layout: followed } = await runLayout(source('A->C: next'));
    const replyY = (layout: ZenumlLayout): number =>
      layout.messages.find((message) => message.kind === 'return')!.y;
    const followingY = (layout: ZenumlLayout): number =>
      layout.messages.find((message) => message.label === 'after()')!.y;
    expect(replyY(last) - replyY(followed)).toBe(1);
    const { layout: commented } = await runLayout(
      source('').replace('return X', '// reply\nreturn X')
    );
    expect(replyY(commented) - replyY(last)).toBe(commented.comments[0]!.rect.height);
    // The additional async message takes a 16px row and margin; the earlier
    // return's visible row also grows from 4px to 20px.
    expect(followingY(followed) - followingY(last)).toBe(48);
  });

  it('lays out groups, comments, dividers, refs, and all fragment kinds cleanly', async () => {
    const { layout, violations } = await runLayout(FULL_DEMO);
    expect(violations).toEqual([]);
    expect(layout.title?.text).toBe('BookLibService Borrow');
    expect(layout.groups).toHaveLength(1);
    expect(layout.groups[0]!.label).toBe('Core');
    expect(layout.comments).toHaveLength(1);
    expect(layout.comments[0]!.text).toBe('Borrow a book');
    expect(layout.dividers).toHaveLength(1);
    expect(layout.dividers[0]!.label).toBe('Summary');
    expect(layout.refs).toHaveLength(1);
    expect(layout.refs[0]!.label).toBe('Receipt generation');
    expect(layout.messages.some((message) => message.label === 'Receipt generation')).toBe(false);
    expect(layout.fragments.length).toBeGreaterThanOrEqual(2);

    const cell = await runLayout(FULL_DEMO, {
      units: cellProfile(),
      measurer: cellMeasurer,
    });
    expect(cell.violations).toEqual([]);
  });

  it('supports loop, opt, par, critical, and section fragments', async () => {
    const src = `zenuml
      @Starter S
      while(running) {
        S.tick()
      }
      opt {
        S.maybe()
      }
      par {
        A.work()
        B.work()
      }
      critical(lock) {
        A.commit()
      }
      section "Phase 1" {
        B.finish()
      }`;
    const { layout, violations } = await runLayout(src);
    expect(violations).toEqual([]);
    expect(layout.fragments.map((f) => f.fragment)).toEqual([
      'loop',
      'opt',
      'par',
      'critical',
      'section',
    ]);
  });

  it('respects mirrorActors, showSequenceNumbers, and explicit participant width', async () => {
    const src = `zenuml
      @Starter Alice 220
      Bob
      Alice->Bob: hello
      Bob-->Alice: world`;
    const plain = await runLayout(src);
    const withOptions = await runLayout(src, {
      config: { zenuml: { mirrorActors: true, showSequenceNumbers: true } },
    });
    expect(withOptions.violations).toEqual([]);
    expect(withOptions.layout.mirrorActors).toBe(true);
    expect(withOptions.layout.bounds.height).toBeGreaterThan(plain.layout.bounds.height);
    expect(withOptions.layout.messages.map((m) => m.sequenceNumber)).toEqual([1, 2]);
    const alice = withOptions.layout.participants.find((p) => p.id === 'Alice')!;
    expect(alice.width).toBeGreaterThanOrEqual(220);
  });

  it('handles an empty diagram with positive non-NaN bounds', async () => {
    const { layout, violations } = await runLayout('zenuml\n');
    expect(violations).toEqual([]);
    expect(layout.participants.map(({ id }) => id)).toEqual([IMPLICIT_STARTER]);
    expect(layout.bounds).toMatchObject({ width: 122, height: 131 });
  });

  it('draws the default Core starter when an incomplete diagram has no statements', async () => {
    const { layout, violations } = await runLayout('zenuml\ntitle\n');
    expect(violations).toEqual([]);
    expect(layout.participants.map(({ id }) => id)).toEqual([IMPLICIT_STARTER]);
    expect(layout.bounds).toMatchObject({ width: 122, height: 131 });
  });

  it('reserves both Core frame borders around an incomplete condition', async () => {
    const { layout, violations } = await runLayout('zenuml\nif (a\n');
    expect(violations).toEqual([]);
    expect(layout.bounds.width).toBe(142);
    expect(layout.fragments[0]?.rect.width).toBe(120);
  });

  it('projects late aliases without changing prior declarations in the public model', async () => {
    const source = 'zenuml\nAPI as "Initial"\nAPI->DB: run\n@Actor API as "Later"';
    const { layout } = await runLayout(source);
    expect(layout.participants.find(({ id }) => id === 'API')).toMatchObject({
      label: 'Initial',
      kind: 'participant',
    });
    expect(layout.messages.slice(1).map(({ from, to, label }) => [from, to, label])).toEqual([
      [IMPLICIT_STARTER, IMPLICIT_STARTER, 'API'],
      [IMPLICIT_STARTER, IMPLICIT_STARTER, 'Later'],
    ]);
    expect(parseZenuml(source).model.participants[0]).toMatchObject({
      label: 'Later',
      kind: 'actor',
    });
  });

  it('recovers a shortcode-prefixed constructor as a self call only in SVG', async () => {
    const source = 'zenuml\nA.run() {\n  worker = new [rocket] Worker()\n}';
    const { layout: normal } = await runLayout(source, {
      units: cellProfile(),
      measurer: cellMeasurer,
    });
    const { layout } = await runLayout(source);
    expect(normal.participants.some(({ id }) => id === 'worker:Worker')).toBe(true);
    expect(layout.participants.some(({ id }) => id === 'worker:Worker')).toBe(false);
    expect(layout.messages[1]).toMatchObject({
      kind: 'sync',
      from: 'A',
      to: 'A',
      label: '[rocket] Worker()',
    });
  });

  it('keeps fractional actor text at its Core slot coordinate before the frame transform', async () => {
    const label = 'Long Participant';
    const { layout } = await runLayout(
      `zenuml
A as "${label}"
B
A->B: hi`,
      {
        measurer: {
          ...tableMeasurer,
          width: (text, font, spacing) =>
            text === label ? 104.25 : tableMeasurer.width(text, font, spacing),
        },
      }
    );
    expect(layout.participants[0]).toMatchObject({ centerX: 62, width: 120.25 });
    expect(layout.bounds.x).toBe(-11);
  });

  it('draws section titles in the header and formats call arguments only for SVG', async () => {
    const source = 'zenuml\nsection(setup) { A.run( x, y = "two words" ) }';
    const { layout } = await runLayout(source);
    expect(layout.fragments[0]).toMatchObject({ tabLabel: 'setup', customTitle: true });
    expect(layout.fragments[0]?.guardCondition).toBeUndefined();
    expect(layout.messages[0]?.label).toBe('run(x,y = "two words")');
    expect(parseZenuml(source).model.statements[0]).toMatchObject({
      sections: [{ statements: [{ args: 'x, y = "two words"' }] }],
    });
  });

  it('uses the full assignment signature for the Core right edge of a self call', async () => {
    const src = 'zenuml\nA.run() {\n result = work\n}';
    const { layout } = await runLayout(src, {
      measurer: {
        ...tableMeasurer,
        width(text, font, spacing) {
          return text === 'result = work' ? 100 : tableMeasurer.width(text, font, spacing);
        },
      },
    });
    const call = layout.messages.at(-1)!;
    expect(call.label).toBe('work');
    expect(call.selfAssignment?.name).toBe('result');
    // The positioned SVG label includes the two gaps around "=".
    expect(layout.bounds.width).toBe(280);
    expect(call.fromX + 6 + call.labelBox.width).toBeLessThan(
      layout.bounds.x + layout.bounds.width
    );
  });

  it.each(['[rocket] launch', 'done'])(
    'preserves the Core recovery rows before the argument %s',
    async (argument) => {
      const source = `zenuml\nA.run(items[0], ${argument})`;
      const { layout: normal } = await runLayout(source, {
        units: cellProfile(),
        measurer: cellMeasurer,
      });
      const { layout } = await runLayout(source);
      expect(normal.messages).toHaveLength(1);
      expect(layout.messages.map((message) => message.label)).toEqual([
        '',
        'run(',
        'items',
        argument,
      ]);
      expect(layout.messages.map((message) => message.sequenceBadge?.text)).toEqual([
        '1',
        '2',
        '3',
        '7',
      ]);
      // Core recovers three synchronous self-call rows of 53px each.
      expect(layout.bounds.height).toBe(456);
    }
  );

  it('retains a following statement after recovering a numeric index', async () => {
    const source = 'zenuml\nA.run(items[7])\nB.ok()';
    const { layout } = await runLayout(source);
    expect(layout.messages.map((message) => [message.label, message.sequenceBadge?.text])).toEqual([
      ['', '1'],
      ['run(', '2'],
      ['items', '3'],
      ['ok()', '7'],
    ]);
  });

  it('keeps leading assignment types out of the participant list', async () => {
    const source = 'zenuml\nFirst\nReceipt result = Payment.charge()\nAfter later = Payment.more()';
    const { layout } = await runLayout(source);
    expect(layout.participants.map(({ id }) => id)).toEqual([IMPLICIT_STARTER, 'First', 'Payment']);
    expect(parseZenuml(source).model.participants.map(({ id }) => id)).toEqual([
      'First',
      'Payment',
    ]);
  });

  it('puts an empty catch separator at the fragment start and keeps later calls', async () => {
    const source = 'zenuml\ntry {} catch\nB.go()';
    const { layout, violations } = await runLayout(source, { missingOpener: true });
    expect(violations).toEqual([]);
    expect(layout.fragments[0]?.sections[0]).toMatchObject({
      kind: 'catch',
      y: layout.fragments[0]?.rect.y,
    });
    expect(layout.messages.map(({ label }) => label)).toEqual(['go()']);
  });

  it.each(['try', 'try {} catch', 'try {} finally'])(
    'draws a recovered %s body like the explicitly opened block',
    async (header) => {
      const body = '\nA->B: work\nB.go()\n}\nC.after()';
      const recovered = await runLayout(`zenuml\n${header}${body}`, { missingOpener: true });
      const explicit = await runLayout(`zenuml\n${header} {${body}`);
      expect(recovered.violations).toEqual([]);
      expect(recovered.layout).toEqual(explicit.layout);
      const [fragment] = recovered.layout.fragments;
      const [first, second, following] = recovered.layout.messages;
      expect(first!.y).toBeGreaterThan(fragment!.rect.y);
      expect(second!.y).toBeLessThan(fragment!.rect.y + fragment!.rect.height);
      expect(following!.y).toBeGreaterThan(fragment!.rect.y + fragment!.rect.height);
    }
  );

  it('keeps normal Core boxes at 40 pixels with tall stereotype font metrics', async () => {
    const { layout } = await runLayout('zenuml\n<<svc>> API\n@Actor User\nUser->API: hello', {
      measurer: {
        ...tableMeasurer,
        metrics: () => ({ ascent: 16, descent: 6, lineHeight: 22 }),
      },
    });
    expect(layout.participants.map(({ height, lifelineTopY }) => [height, lifelineTopY])).toEqual([
      [40, 102],
      [40, 102],
    ]);
  });

  it('uses the Core icon band across the built-in light themes', async () => {
    const src = `zenuml
      @Actor User
      @Database DB
      User->DB: query`;
    const redux = await runLayout(src, { theme: 'redux-color' });
    const classic = await runLayout(src, { theme: 'classic' });
    expect(redux.violations).toEqual([]);
    expect(classic.violations).toEqual([]);
    expect(redux.layout.participants[0]!.glyphBand).toBe(24);
    expect(classic.layout.participants[0]!.glyphBand).toBe(24);
  });
});

it('uses the Core slot width independently from the default icon box', async () => {
  const widths = new Map([
    ['Web User', 60],
    ['Orders DB', 65],
  ]);
  const measurer: Measurer = {
    id: 'zenuml-slot-fixture',
    width: (text, font, style) => widths.get(text) ?? tableMeasurer.width(text, font, style),
    metrics: (font) => tableMeasurer.metrics(font),
  };
  const { layout } = await runLayout(
    `zenuml
    @Actor A as "Web User"
    @Database B as "Orders DB"
    A->B: x`,
    { measurer }
  );
  const [a, b] = layout.participants;
  // Core allocates 40px for the icon and its slot padding, plus a 20px slot margin.
  expect(b!.centerX - a!.centerX).toBe((60 + 65) / 2 + 60);
});

it('uses the virtual default target only for unqualified top-level explicit-starter calls', async () => {
  const { layout, violations } = await runLayout(`zenuml
    @Starter(User)
    First
    second()
    User.explicit() { inside() }`);
  const [first, second, explicit, inside] = layout.messages;
  expect(layout.participants.map((p) => p.id)).toEqual(['User']);
  expect([first, second].every((msg) => msg && msg.fromX > msg.toX && !msg.selfLoop)).toBe(true);
  expect([explicit, inside].every((msg) => !!msg?.selfLoop)).toBe(true);
  expect(layout.activations.filter((a) => a.virtualStarter)).toHaveLength(2);
  expect(violations).toEqual([]);
});

it('places one inset separator between adjacent parallel messages', async () => {
  const { layout, violations } = await runLayout(`zenuml
    A B
    par {
      A->B: one
      A->B: two
      A->B: three
    }`);
  const [parallel] = layout.fragments;
  expect(parallel?.sections).toHaveLength(2);
  expect(parallel?.sections.map(({ y }) => y)).toEqual(
    layout.messages.slice(1).map(({ y }) => y - 16.5)
  );
  expect(parallel?.sections.every(({ contentInsetLeft = 0 }) => contentInsetLeft > 0)).toBe(true);
  expect(violations).toEqual([]);
});

it('uses the Core SVG single-slot width for a short root ref', async () => {
  const { layout, violations } = await runLayout('zenuml\nref ("x",\n  A)');
  expect(layout.refs[0]).toMatchObject({ label: 'x', participants: ['A'], rect: { width: 120 } });
  expect(layout.bounds.width).toBe(142);
  expect(layout.messages).toHaveLength(0);
  expect(violations).toEqual([]);
});

it('spans the caller and the sole named lifeline of a nested ref', async () => {
  const { layout, violations } = await runLayout(
    'zenuml\nA B C\nA.run() {\n  ref ("Shared", B)\n}'
  );
  const axis = (id: string): number => layout.participants.find((p) => p.id === id)!.centerX;
  const [ref] = layout.refs;
  expect(ref?.participants).toEqual(['B']);
  expect(ref!.rect.x).toBeLessThan(axis('A'));
  expect(ref!.rect.x + ref!.rect.width).toBeGreaterThan(axis('B'));
  expect(ref!.rect.x + ref!.rect.width).toBeLessThan(axis('C'));
  expect(layout.messages).toHaveLength(1);
  expect(violations).toEqual([]);
});

it('supports an empty canonical ref title with an explicit span and no trailing recovery', async () => {
  const { layout } = await runLayout('zenuml\nA B\nA->B: start\nref ("", A, B)\nA->B: end');
  expect(layout.refs[0]).toMatchObject({ label: '', participants: ['A', 'B'] });
  expect(layout.messages.map(({ label }) => label)).toEqual(['start', 'end']);
});

it('draws numbered reference frames and uses the first argument in cell layouts', async () => {
  const { layout } = await runLayout(
    `zenuml
    API DB
    ref(Payment,API,DB)
    ref ("", API, DB)`
  );
  const [core, empty] = layout.refs;
  expect(core?.coreFragment).toMatchObject({
    fragment: 'ref',
    number: '1',
    refTitle: core?.labelBox,
  });
  expect(empty?.coreFragment).toMatchObject({ fragment: 'ref', number: '2' });
  expect(empty?.label).toBe('');
  expect(empty?.participants).toEqual(['API', 'DB']);
  const cell = await runLayout('zenuml\nAPI DB\nref ("", API, DB)', {
    units: cellProfile(),
    measurer: cellMeasurer,
  });
  expect(cell.layout.refs[0]).toMatchObject({ label: '', participants: ['API', 'DB'] });
  expect(cell.layout.messages).toHaveLength(0);
});

describe('SVG statement bounds', () => {
  it('reserves the comment once above the ref and leaves the next message visible', async () => {
    const { layout } = await runLayout(
      'zenuml\nA B\n// one\n// two\nref ("Shipment", A, B)\nA->B: next'
    );
    const { layout: plain } = await runLayout('zenuml\nA B\nref ("Shipment", A, B)\nA->B: next');
    const ref = layout.refs[0]!.rect;
    const note = layout.comments[0]!.rect;
    const next = layout.messages.at(-1)!;
    expect(ref.height).toBe(plain.refs[0]!.rect.height);
    expect(note.y + note.height).toBeLessThanOrEqual(ref.y);
    expect(ref.y + ref.height).toBeLessThanOrEqual(next.labelY - next.labelBox.height / 2);
  });
  it('stays clear of a wide starter message when placing its number', async () => {
    const { layout } = await runLayout(
      'zenuml\n@Starter(User)\nGateway\nRepository\nGateway.submit()'
    );
    const m = layout.messages.find((msg) => msg.label === 'Repository')!;
    const badge = m.sequenceBadge!.rect;
    expect(badge.x + badge.width).toBeLessThanOrEqual(m.labelX - m.labelBox.width / 2);
  });
});

it('accounts for layout work across nested calls and frames', async () => {
  await expect(
    runLayout('zenuml\nA.go() { if (valid) { B.send() } }', { workLimit: 1 })
  ).rejects.toThrow('ZenUML layout exceeded');
});

it('fits the complete typed return and wide comments inside the viewBox', async () => {
  const { layout } = await runLayout(
    'zenuml\n// ' +
      'some text '.repeat(30) +
      '\nA.get() { VeryLongReturnTypeThatNeedsAdditionalSpace result = B.go() }'
  );
  const msg = layout.messages.find((m) => m.returnType)!;
  expect(msg.returnType).toBe('VeryLongReturnTypeThatNeedsAdditionalSpace');
  expect(layout.bounds.width).toBeGreaterThan(layout.comments[0]!.rect.width);
  const { layout: typed } = await runLayout(
    'zenuml\nA.get() { VeryLongReturnTypeThatNeedsAdditionalSpace result = B.go() }'
  );
  const result = typed.messages.find((m) => m.returnType)!;
  expect(typed.bounds.width).toBeGreaterThan(result.labelX + result.labelBox.width / 2);
});

describe('multi-line diagram titles', () => {
  const body = `  @Actor Client
  @Boundary OrderController
  Client->OrderController.post(payload) {
    OrderService.create(payload) {
      return order
    }
    return ok
  }`;

  it('grows the title tab and shifts diagram rows down for a multi-line title', async () => {
    const { layout: single, violations: singleViolations } = await runLayout(
      `zenuml\n  title Create an order\n${body}`
    );
    const { layout: multi, violations: multiViolations } = await runLayout(
      `zenuml\n  title Order service<br/>Create an order<br/>Version 2\n${body}`
    );
    expect(singleViolations).toEqual([]);
    expect(multiViolations).toEqual([]);

    const singleTab = single.title!.tabRect!;
    const multiTab = multi.title!.tabRect!;
    // Tab width is sized to the widest line ("Create an order"), not the whole text with `<br/>`.
    expect(multiTab.width).toBeCloseTo(singleTab.width, 5);
    expect(multiTab.height).toBeGreaterThan(singleTab.height);

    // Every line of the title stays inside the tab box.
    const titleTop = multi.title!.y - multi.title!.box.height / 2;
    const titleBottom = multi.title!.y + multi.title!.box.height / 2;
    expect(titleTop).toBeGreaterThan(multiTab.y);
    expect(titleBottom).toBeLessThan(multiTab.y + multiTab.height);

    // Participants, rows, activations and overall frame height shift down by the tab growth.
    const shift = multiTab.height - singleTab.height;
    expect(multi.participants[0]!.topY - single.participants[0]!.topY).toBe(shift);
    expect(multi.messages[0]!.y - single.messages[0]!.y).toBe(shift);
    expect(multi.activations[0]!.rect.y - single.activations[0]!.rect.y).toBe(shift);
    expect(multi.bounds.height - single.bounds.height).toBe(shift);
  });

  it('shifts groups, created participants, fragments, and parallel dividers with the frame header', async () => {
    const scene = `  group Backend {
    A
    B
  }
  A.start() {
    svc = new Worker()
    if (ok) {
      par {
        A->B: first
        B->svc: second
      }
    } else {
      A->B: fallback
    }
  }`;
    const { layout: single, violations: v1 } = await runLayout(`zenuml\n  title One\n${scene}`);
    const { layout: multi, violations: v2 } = await runLayout(
      `zenuml\n  title One<br/>Two<br/>Three\n${scene}`
    );
    expect(v1).toEqual([]);
    expect(v2).toEqual([]);

    const shift = multi.title!.tabRect!.height - single.title!.tabRect!.height;
    expect(shift).toBeGreaterThan(0);
    expect(multi.groups[0]!.rect.y - single.groups[0]!.rect.y).toBe(shift);
    expect(multi.groups[0]!.rect.height).toBe(single.groups[0]!.rect.height);
    const createdSingle = single.participants.find((p) => p.createdY !== undefined)!;
    const createdMulti = multi.participants.find((p) => p.createdY !== undefined)!;
    expect(createdMulti.createdY! - createdSingle.createdY!).toBe(shift);
    for (let i = 0; i < single.fragments.length; i++) {
      expect(multi.fragments[i]!.rect.y - single.fragments[i]!.rect.y).toBe(shift);
      for (let s = 0; s < single.fragments[i]!.sections.length; s++) {
        expect(multi.fragments[i]!.sections[s]!.y - single.fragments[i]!.sections[s]!.y).toBe(
          shift
        );
      }
    }
  });

  it('encloses a tall multi-line title inside the frame when the diagram has no statements', async () => {
    const { layout, violations } = await runLayout(
      'zenuml\n  title L1<br/>L2<br/>L3<br/>L4<br/>L5<br/>L6'
    );
    expect(violations).toEqual([]);
    const tab = layout.title!.tabRect!;
    expect(layout.bounds.height).toBeGreaterThanOrEqual(tab.y + tab.height + 1);
  });
});
