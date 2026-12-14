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
    readonly units?: UnitProfile;
    readonly measurer?: Measurer;
    readonly config?: Readonly<Record<string, unknown>>;
    readonly theme?: ThemeName;
  } = {}
): Promise<{ layout: ZenumlLayout; violations: string[] }> {
  const { model, diagnostics } = parseZenuml(src);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  expect(errors).toEqual([]);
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
    ref(BookLibService, Receipt) "Receipt generation"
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
    expect(layout.participants).toEqual([]);
    expect(layout.bounds.width).toBeGreaterThan(0);
    expect(layout.bounds.height).toBeGreaterThan(0);
  });

  it('uses the Core icon band across the built-in light themes', async () => {
    const src = `zenuml
      @Actor User
      @Database DB
      User->DB: query`;
    const redux = await runLayout(src, { theme: 'redux-color' });
    const classic = await runLayout(src, { theme: 'default' });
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

it('draws the Core ref as a numbered frame while keeping the explicit native title form', async () => {
  const { layout } = await runLayout(`zenuml
    API DB
    ref(Payment,API,DB)
    ref(API, DB) ""`);
  const [core, extension] = layout.refs;
  expect(core?.coreFragment).toMatchObject({
    fragment: 'ref',
    number: '1',
    guardCondition: 'ref(Payment,API,DB)',
  });
  expect(extension?.coreFragment).toBeUndefined();
  expect(extension?.label).toBe('');
  expect(extension?.participants).toEqual(['API', 'DB']);
});
