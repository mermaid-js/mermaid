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

const assignedCallRows = Array.from(
  { length: 20 },
  (_, index) => `v${index} = A.f() { B.g() }`
).join('\n');

describe('statement row geometry', () => {
  it('places creation and following messages after assigned call returns', async () => {
    const source = `${assignedCallRows}
new C()
A->C: after`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const creation = geometry.messages.find((row) => row.kind === 'create')!;
    expect(creation.y).toBeGreaterThan(
      Math.max(...geometry.messages.filter((row) => row.kind === 'return').map((row) => row.y))
    );
    const after = geometry.messages.find((row) => row.label === 'after')!;
    expect(after.y).toBeGreaterThan(creation.y);
    expect(after.y).toBeLessThan(geometry.bounds.height + geometry.bounds.y);
  });
  it('keeps parallel separators between the messages after assigned calls', async () => {
    const source = `${assignedCallRows}
par {
 A->B: one
 A->B: two
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const [one, two] = ['one', 'two'].map(
      (label) => geometry.messages.find((row) => row.label === label)!
    );
    const fragment = geometry.fragments.find((row) => row.fragment === 'par')!;
    const separator = fragment.sections[0]!;
    expect(separator.y).toBeGreaterThan(one!.y);
    expect(separator.y).toBeLessThan(two!.y);
  });
  it('keeps the first creation box and draws the repeated creation on its own row', async () => {
    const source = `A.start() {
 new B()
 B.work()
 new B()
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const [first, second] = geometry.messages.filter((row) => row.kind === 'create');
    const work = geometry.messages.find((row) => row.label === 'work()')!;
    expect(first!.y).toBeLessThan(work.y);
    expect(second!.y).toBeGreaterThan(work.y);
    const actor = geometry.participants.find((row) => row.id === 'B')!;
    expect(actor.topY + actor.height / 2).toBe(first!.y);
  });
  it('anchors an incoming async message to the innermost target activation', async () => {
    const source = `A B
B.run() {
 B.reenter() {
 A->B: hi
 }
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const message = geometry.messages.find((row) => row.label === 'hi')!;
    const bars = geometry.activations.filter(
      (bar) =>
        bar.participant === 'B' &&
        bar.rect.y <= message.y &&
        bar.rect.y + bar.rect.height >= message.y
    );
    expect(bars).toHaveLength(2);
    expect(message.toX).toBeCloseTo(Math.max(...bars.map((bar) => bar.rect.x)));
  });
});

describe('text containment and nested geometry', () => {
  it('includes the long group name in its outline', async () => {
    const source = `group ThisIsAnExtremelyLongGroupTitleThatShouldRemainReadable { A B }
A->B: ping`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const group = geometry.groups[0]!;
    expect(group.rect.width).toBeGreaterThan(group.labelBox!.width);
  });
  it('fits an unbroken alias inside its participant box', async () => {
    const source = `A as "ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel"
B
A->B: ping`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const participant = geometry.participants.find((row) => row.id === 'A')!;
    expect(participant.width).toBeGreaterThan(participant.labelWidth!);
  });
  it('keeps a fragment comment within the fragment frame', async () => {
    const source = `A B
// ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel
opt {
 A->B: ping
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const comment = geometry.comments[0]!;
    const fragment = geometry.fragments[0]!;
    expect(fragment.rect.x + fragment.rect.width).toBeGreaterThan(
      comment.rect.x + comment.rect.width
    );
  });
  it('places a self-call loop against its adjusted activation', async () => {
    const source = `A.run() {
x = B.work() { return value }
y = B.more() { return value }
self()
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const call = geometry.messages.find((msg) => msg.selfLoop)!;
    const inner = geometry.activations.find((act) => act.ast === call.ast)!;
    expect(Math.abs(call.selfLoop!.bottom - inner.rect.y)).toBeLessThanOrEqual(1);
  });
  it('leaves room for a true self-call before the next lifeline', async () => {
    const source = `A B
A.run() {
 longMethodNameThatShouldNotCrossTheNextLifelineEver()
}
A->B: ping`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const call = geometry.messages.find((msg) => msg.selfLoop)!;
    const next = geometry.participants.find((row) => row.id === 'B')!;
    expect(next.centerX).toBeGreaterThan(call.labelX + call.labelBox.width / 2);
  });
});

it('keeps repeated assignment returns inside their fragment and before the next row', async () => {
  const source = `A B
A.run() {
opt {
v0 = B.f() {}
v1 = B.f() {}
v2 = B.f() {}
v3 = B.f() {}
v4 = B.f() {}
v5 = B.f() {}
v6 = B.f() {}
v7 = B.f() {}
v8 = B.f() {}
v9 = B.f() {}
v10 = B.f() {}
v11 = B.f() {}
v12 = B.f() {}
v13 = B.f() {}
v14 = B.f() {}
v15 = B.f() {}
v16 = B.f() {}
v17 = B.f() {}
v18 = B.f() {}
v19 = B.f() {}
}
A->B: next
}`;
  const { layout } = await runLayout('zenuml\n' + source);
  const fragment = layout.fragments.find((row) => row.fragment === 'opt')!;
  const next = layout.messages.find((row) => row.label === 'next')!;
  const lastReturn = Math.max(
    ...layout.messages.filter((row) => row.implicitReturn).map((row) => row.y)
  );
  expect(lastReturn).toBeLessThan(fragment.rect.y + fragment.rect.height);
  expect(next.y).toBeGreaterThan(fragment.rect.y + fragment.rect.height);
});

it('places empty catch and finally separators on distinct rows inside the try frame', async () => {
  const { layout } = await runLayout('zenuml\ntry {} catch (e) {} finally {}');
  const fragment = layout.fragments[0]!;
  const [caught, final] = fragment.sections;
  expect([caught!.kind, final!.kind]).toEqual(['catch', 'finally']);
  expect(caught!.y).toBeGreaterThan(fragment.rect.y);
  expect(final!.y).toBeGreaterThan(caught!.y);
  expect(final!.y).toBeLessThan(fragment.rect.y + fragment.rect.height);
});

describe('frame boundaries', () => {
  it('keeps the else separator between branches with prior assigned returns', async () => {
    const source = `v0 = A.f() { B.g() }
v1 = A.f() { B.g() }
v2 = A.f() { B.g() }
v3 = A.f() { B.g() }
v4 = A.f() { B.g() }
v5 = A.f() { B.g() }
v6 = A.f() { B.g() }
v7 = A.f() { B.g() }
v8 = A.f() { B.g() }
v9 = A.f() { B.g() }
v10 = A.f() { B.g() }
v11 = A.f() { B.g() }
v12 = A.f() { B.g() }
v13 = A.f() { B.g() }
v14 = A.f() { B.g() }
v15 = A.f() { B.g() }
v16 = A.f() { B.g() }
v17 = A.f() { B.g() }
v18 = A.f() { B.g() }
v19 = A.f() { B.g() }
if(x) { A->B: left
} else { A->B: right
}
par { A->B: one
} { A->B: two
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const left = geometry.messages.find((row) => row.label === 'left')!;
    const right = geometry.messages.find((row) => row.label === 'right')!;
    const frame = geometry.fragments.find((row) => row.fragment === 'alt')!;
    expect(frame.sections[0]!.y).toBeGreaterThan(left.y);
    expect(frame.sections[0]!.y).toBeLessThan(right.y);
  });
  it('places a nested comment outside its innermost activation', async () => {
    const source = `A B
A.run() {
 A.more() {
 A.deeper() {
 // hello there
 A->B: ping
 }
 }
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const comment = geometry.comments[0]!;
    const active = geometry.activations.filter(
      (bar) =>
        bar.participant === 'A' &&
        bar.rect.y <= comment.rect.y &&
        bar.rect.y + bar.rect.height >= comment.rect.y
    );
    expect(active).toHaveLength(3);
    expect(comment.rect.x).toBeGreaterThanOrEqual(
      Math.max(...active.map((bar) => bar.rect.x + bar.rect.width))
    );
  });
  it('contains an overlong divider label inside its fragment', async () => {
    const source = `A B
if(x) {
== ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel ==
A->B: ping
}`;
    const { layout: geometry } = await runLayout('zenuml\n' + source);
    const label = geometry.dividers[0]!.labelRect;
    const frame = geometry.fragments[0]!.rect;
    expect(label.x).toBeGreaterThan(frame.x);
    expect(label.x + label.width).toBeLessThan(frame.x + frame.width);
  });
  it('contains an overlong divider and mirrored actors inside the viewport', async () => {
    const source = `A B
== ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel ==
A->B: ping`;
    const { layout: geometry } = await runLayout('zenuml\n' + source, {
      config: { zenuml: { mirrorActors: true } },
    });
    const label = geometry.dividers[0]!.labelRect;
    expect(label.x).toBeGreaterThan(geometry.bounds.x);
    expect(label.x + label.width).toBeLessThan(geometry.bounds.x + geometry.bounds.width);
    const { bottomY, height } = geometry.participants.find((p) => p.id === 'A')!;
    expect(bottomY + height).toBeLessThanOrEqual(geometry.bounds.y + geometry.bounds.height);
  });
  it('prevents long actor boxes from overlapping at low margins', async () => {
    const source = `A as "123456789999"
B as "123456789999"
A->B: go`;
    const { layout: geometry } = await runLayout('zenuml\n' + source, {
      config: { zenuml: { actorMargin: 10 } },
      measurer: {
        ...tableMeasurer,
        width: (text, font, spacing) =>
          text === '123456789999' ? 100 : tableMeasurer.width(text, font, spacing),
      },
    });
    const [a, b] = geometry.participants;
    expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width);
  });
  it('starts the first message below a host-measured tall header', async () => {
    const source = `@Cloud A
B
A->B: go`;
    const { layout: geometry } = await runLayout('zenuml\n' + source, {
      measurer: { ...tableMeasurer, metrics: () => ({ ascent: 60, descent: 20, lineHeight: 80 }) },
    });
    const topEnd = Math.max(...geometry.participants.map((p) => p.topY + p.height));
    expect(geometry.messages[0]!.y).toBeGreaterThan(topEnd);
  });
});
