import { groupInk } from './group-ink.ts';
import { createTheme, loadTheme } from '@mermaid-js/core/theme';
import { describe, expect, it } from 'vitest';
import { assertInert, checkColor, esc, streamWriter } from '@mermaid-js/core/svg';
import type { ThemeName } from '@mermaid-js/core/theme';
import { createRenderHarness } from '@mermaid-js/shared/testing/render-harness';

import { nightlyFixture } from '../mmd.fixtures.ts';
import { zenuml } from '../plugin.ts';
import { renderCoreDivider } from './core-divider.ts';
import { THEME_VARIABLES } from '../theme/vocabulary.ts';

const renderZenumlForTest = createRenderHarness(zenuml, {
  below: { zenuml: zenuml.configDefaults },
});

const BASIC = `zenuml
  A.method() {
    if(x) {
      B.method() {
        selfCall() { return X }
      }
    }
  }`;

const RICH_DIAGRAM = `zenuml
  title Payment Flow
  accTitle: Payment sequence
  accDescr: Shows user checkout across services
  @Actor Customer
  @Boundary Gateway
  @Control Orchestrator
  @Entity Order
  group Storage #F0F4FF {
    @Database OrdersDB #E0F7FA
    @Collections Shards
    @Queue Events
  }
  @Cloud Stripe
  <<service>> Billing
  // Start checkout
  Customer.checkout(cart) {
    Gateway.authorize(cart) {
      order = new Order(cart) {
        validate()
      }
      if(order.valid) {
        OrdersDB.save(order)
        Events->Stripe: charge
        Stripe-->Gateway: ok
      } else {
        Billing.reject(order)
      }
    }
    == Confirmation ==
    ref ("Send email", Customer, Gateway)
    return order
  }`;

describe('renderZenuml', () => {
  it('paints the native frame and the first participant at the Core dimensions', async () => {
    const res = await renderZenumlForTest('zenuml\nA->B: ok');
    expect(res.svg).toContain('viewBox="0 0 222 179"');
    expect(res.svg).not.toContain('class="zenuml-frame-header"');
    expect(res.svg).toContain('class="zenuml-content" transform="translate(11,0)"');
    expect(res.svg).toMatch(
      /class="zenuml-actor-box"[^>]*x="10.5" y="62.5" width="79" height="39" rx="3.5"/
    );
    expect(res.svg).toMatch(/class="zenuml-lifeline"[^>]*x1="50.5" y1="102"[^>]*stroke-width="1"/);
  });

  it.each([true, false])('fits nested SVG tabs with numbering %s', async (showSequenceNumbers) => {
    const { layout, svg } = await renderZenumlForTest(
      `zenuml
      title This is a deliberately long diagram title that must fit its own tab
      A B
      if(ready) {
        while(available) {
          ref("Follow-up", A, B)
        }
      }`,
      { config: { theme: 'dark', zenuml: { showSequenceNumbers } } }
    );
    const frames = [...layout.fragments, ...layout.refs.map((ref) => ref.coreFragment!)];
    expect(frames).toHaveLength(3);
    for (const frame of frames) {
      expect(frame.tabRect.height).toBe(25);
      expect(frame.tabRect.width).toBeLessThan(frame.rect.width);
      expect(frame.number !== undefined).toBe(showSequenceNumbers);
    }
    expect(layout.title?.tabRect?.height).toBe(33);
    expect(layout.bounds.width).toBeGreaterThan(layout.title!.tabRect!.width);
    expect(svg.match(/class="zenuml-fragment-header-rule"/gu)).toHaveLength(3);
    expect(svg).toContain('class="zenuml-frame-header"');
  });

  it('places a single sync self-call and a following cross-participant message on separate rows', async () => {
    const { layout, svg } = await renderZenumlForTest(
      'zenuml\nA.m() {\n method()\n B.after()\n}\nA->B: done'
    );
    const call = layout.messages.find(({ label }) => label === 'method()')!;
    const activation = layout.activations.find(({ ast }) => ast === call.ast)!;
    expect(activation.rect.y - call.coreSelfTop!).toBe(29);
    expect(activation.rect.height).toBe(24);
    expect(call.selfLoop!.bottom - call.y).toBe(13);
    expect(layout.messages.find(({ label }) => label === 'after()')?.y).toBe(222.5);
    expect(layout.messages.find(({ label }) => label === 'done')?.y).toBe(294.5);
    expect(svg).toMatch(
      /y="151"[^>]* class="zenuml-message-label message-label"[^>]*>method\(\)<\//
    );
    expect(svg).toMatch(/<svg[^>]* y="153"[^>]*><path[^>]*class="self-call-line"/);
    expect(call.sequenceBadge?.rect.y).toBe(call.coreSelfTop);
  });

  it('adds the sync row height through a nested activation and leaves async loop geometry intact', async () => {
    const { layout } = await renderZenumlForTest(
      'zenuml\nA.m() {\n if (x) {\n  outer() {\n   while (y) {\n    inner()\n    B.after()\n   }\n  }\n }\n}\nA->A: ping\nA->B: done'
    );
    const outer = layout.messages.find(({ label }) => label === 'outer()')!;
    const inner = layout.messages.find(({ label }) => label === 'inner()')!;
    expect(inner.coreSelfTop! - outer.coreSelfTop!).toBe(117);
    const ping = layout.messages.find(({ label }) => label === 'ping')!;
    expect(ping.y - ping.coreSelfTop!).toBe(22);
    expect(ping.selfLoop!.bottom - ping.y).toBe(13);
    expect(layout.messages.find(({ label }) => label === 'done')!.y - ping.coreSelfTop!).toBe(75.5);
  });

  it('keeps the participant icon and emoji in adjacent bands', async () => {
    const { svg, layout } = await renderZenumlForTest('zenuml\n@Database [fire] DB\nDB->A: ping');
    const participant = layout.participants.find((item) => item.id === 'DB')!;
    const icon = /class="zenuml-participant-icon" transform="translate\(([^,]+),[^)]+\)"/u.exec(
      svg
    );
    const emoji = /class="zenuml-participant-emoji" x="([^"]+)"/u.exec(svg);
    const origin = Number(icon?.[1]);
    expect(Math.abs(Number(emoji?.[1]) - origin - 28)).toBeLessThan(0.01);
    expect(
      Math.abs(origin - (participant.centerX - (58 + participant.labelWidth!) / 2))
    ).toBeLessThan(0.01);
  });

  it('uses the Core shaft, head viewport, and text anchors for both message directions', async () => {
    const res = await renderZenumlForTest('zenuml\nAlice->Bob: Hello Bob\nBob->Alice: Hi Alice');
    expect(res.svg).toContain('viewBox="0 0 222 211"');
    expect(res.svg).toMatch(/class="zenuml-lifeline"[^>]*y2="210"/);
    expect(res.svg).toMatch(/class="zenuml-message-line"/);
    expect(res.svg).toMatch(
      /<g class="zenuml-arrowhead zenuml-arrowhead-(?:filled|open)" transform="translate\([^"]+\)"/
    );
    expect(res.svg).toContain('transform="scale(-1,1) translate(-7,0)"');
    expect(res.svg).toMatch(/class="zenuml-message-label"[^>]*x="97" y="119"/);
    expect(res.svg).toMatch(/class="zenuml-seq-num"[^>]*x="43"[^>]*text-anchor="end"/);
    expect(res.svg).toMatch(
      /class="zenuml-actor-label"[^>]*y="81.75"[^>]*dominant-baseline="central"/
    );
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
  });

  it('draws type icons, emoji, and plain names in separate SVG elements', async () => {
    const res = await renderZenumlForTest(
      'zenuml\n@Database [fire] Store\n@Actor [eyes] Reviewer\nReviewer->Store: read'
    );
    expect(res.svg.match(/class="zenuml-participant-emoji"/g)).toHaveLength(2);
    expect(res.svg).toMatch(/class="zenuml-participant-emoji"[^>]+font-size="14"/u);
    expect(res.svg).toMatch(/class="zenuml-participant-emoji"[^>]+>🔥<\/text>/u);
    expect(res.svg).toMatch(/class="zenuml-actor-label"[^>]+>Store<\/text>/);
  });

  it('measures small caps in the theme font and draws only fixed fragment keywords that way', async () => {
    const { layout, svg } = await renderZenumlForTest(`zenuml
accTitle: Shipping workflow
A B
if (readyToShip) {
  while (stillWaiting) { A->B: checkIfReady }
} else if (hasStock) {
  A->B: inspectStock
} else {
  A->B: cancel
}
try { A->B: reserve } catch (NeedsStock) { A->B: retry } finally { A->B: tidy }
section ("if Else") { A->B: keepCase }
ref ("Ref Body", A, B)`);
    const [loop, alt, attempt, section] = layout.fragments;
    const ref = layout.refs[0]?.coreFragment;
    expect([loop, alt, attempt, section, ref].map((frame) => frame?.svgTabLabel?.text)).toEqual([
      'LOOP',
      'ALT',
      'TRY',
      'if Else',
      'REF',
    ]);
    expect(alt?.guardHeading).toMatchObject({ text: 'IF', fontSize: 8.4 });
    expect(alt?.sections.map(({ keyword }) => keyword?.text)).toEqual(['ELSE IF', 'ELSE']);
    expect(attempt?.sections.map(({ keyword }) => keyword?.text)).toEqual(['CATCH', 'FINALLY']);
    expect(section?.svgTabLabel?.fontSize).toBe(14);
    expect(ref?.svgTabLabel?.fontSize).toBe(9.8);
    for (const frame of [...layout.fragments, ref!]) {
      expect(frame.tabRect.height).toBe(25);
      const label = frame.svgTabLabel!;
      expect(frame.tabRect.width).toBeCloseTo(
        26 + (frame.numberWidth === undefined ? 0 : frame.numberWidth + 14) + label.width + 4 + 10
      );
      expect(frame.tabRect.x + frame.tabRect.width).toBeLessThan(frame.rect.x + frame.rect.width);
      expect(svg).toMatch(
        new RegExp(
          `class="zenuml-fragment-tab-label"[^>]*font-size="${label.fontSize}"[^>]*>${label.text}</text>`,
          'u'
        )
      );
    }
    expect(svg).toMatch(/class="guard-keyword">ELSE IF<\/text>/u);
    expect(svg).toMatch(/class="fragment-section-label fragment-section-keyword">CATCH<\/text>/u);
    expect(svg).toMatch(/class="fragment-condition">readyToShip<\/text>/u);
    expect(svg).toMatch(/class="fragment-section-label">NeedsStock<\/text>/u);
    expect(svg).toMatch(/class="zenuml-ref-label"[^>]*>Ref Body<\/text>/u);
    expect(svg).toContain('checkIfReady');
    expect(svg).toContain('Shipping workflow');
  });

  it('measures a quoted Core section title without its syntax quotes', async () => {
    const { layout, svg } = await renderZenumlForTest(
      'zenuml\nA B\nsection("A long quoted heading") { A->B: done }'
    );
    expect(layout.fragments[0]?.tabLabel).toBe('A long quoted heading');
    expect(svg).toMatch(/class="zenuml-fragment-tab-label"[^>]*>A long quoted heading</u);
  });

  it('draws the resolved emoji in group and section headings from the nightly fixture', async () => {
    const { svg } = await renderZenumlForTest(nightlyFixture('core-syntax'));
    expect(svg).toMatch(/class="zenuml-group-label group-title-text"[^>]*>🚀 Backend</u);
    expect(svg).toMatch(/class="zenuml-fragment-tab-label"[^>]*>🚀 Deploy</u);
  });

  it('preserves Core author contrast and the two stereotype baselines', async () => {
    const res = await renderZenumlForTest('zenuml\n<<svc>> Api #112233');
    expect(res.svg).toMatch(/class="zenuml-actor-meta"[^>]+y="73.75"[^>]+fill="white"/);
    expect(res.svg).toMatch(/class="zenuml-actor-label"[^>]+fill="white"[^>]+y="89.75"/);
  });

  it('paints the self-return icon at full scale in the message text color', async () => {
    const res = await renderZenumlForTest('zenuml\nreturn value');
    expect(res.svg).toMatch(/viewBox="0 0 512 512"/);
    expect(res.svg).toMatch(/class="return-icon" fill="var\(--_zmt\)"/);
  });

  it('draws the guard relative to the header below a fragment comment', async () => {
    const res = await renderZenumlForTest('zenuml\n// Check it\nwhile (ready) { A.go() }');
    expect(res.layout.fragments[0]?.tabRect.y).toBe(127);
    expect(res.svg).toMatch(/y="171"[^>]+class="fragment-condition">ready<\/text>/);
  });

  it('uses an opaque theme surface behind fragment labels', async () => {
    const res = await renderZenumlForTest(BASIC);
    const header = /<path class="zenuml-fragment-header"[^>]*\/>/u.exec(res.svg)?.[0];
    expect(header).toContain('fill-opacity="1"');
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
  });

  it('uses theme ink, borders and badges on dark tabs', async () => {
    const { svg } = await renderZenumlForTest(BASIC, { config: { theme: 'dark' } });
    expect(svg).toContain('--_zfb:var(--mermaid-zenumlFragmentBkg,');
    expect(svg).toMatch(/class="zenuml-fragment-header"[^>]*fill-opacity="1"/u);
    expect(svg).toContain('class="zenuml-fragment-header-rule" stroke="var(--_zfr)"');
    expect(svg).toMatch(/class="zenuml-fragment-number-badge"[^>]*fill-opacity="0.06"/u);
  });

  it('puts only the ref title in the frame spanning the indicated lifelines', async () => {
    const { svg, layout } = await renderZenumlForTest(
      'zenuml\nCaller Left Between Right After\nCaller.run() {\n  ref("Shipping Flow", Left, Right)\n}'
    );
    const col = (id: string): number => layout.participants.find((p) => p.id === id)!.centerX;
    const [ref] = layout.refs;
    expect(ref?.participants).toEqual(['Left', 'Right']);
    expect(ref?.rect.x).toBeGreaterThan(col('Caller'));
    expect(ref?.rect.x).toBeLessThan(col('Left'));
    expect(ref!.rect.x + ref!.rect.width).toBeGreaterThan(col('Right'));
    expect(ref!.rect.x + ref!.rect.width).toBeLessThan(col('After'));
    const frame = svg.split('class="zenuml-fragment zenuml-fragment-ref"')[1]?.split('</g>')[0];
    expect(frame).toContain('class="zenuml-fragment-header"');
    expect(frame).toContain('class="zenuml-fragment-icon"');
    const label = frame?.split('class="zenuml-ref-label"')[1]?.split('</text>')[0];
    expect(label?.split('>')[1]).toBe('Shipping Flow');
    const y = Number(label?.split(' y="')[1]?.split('"')[0]);
    const { rect, labelBox } = ref!;
    const titleCenterY = y - labelBox.baseline + labelBox.height / 2;
    // SVG coordinates serialize to two decimal places.
    expect(Math.abs(titleCenterY - (rect.y + rect.height / 2 + 2))).toBeLessThanOrEqual(0.01);
    expect(svg).not.toContain('ref(Shipping Flow');
  });

  it.each([
    ['ref-empty-label', 'A', 'B'],
    ['compatibility-extensions', 'API', 'Worker'],
  ] as const)('draws a deliberately empty Ref body in %s', async (fixture, start, end) => {
    const { layout, svg } = await renderZenumlForTest(nightlyFixture(fixture));
    const [ref] = layout.refs;
    const axis = (id: string): number => layout.participants.find((p) => p.id === id)!.centerX;
    expect(ref?.label).toBe('');
    expect(ref?.participants).toEqual([start, end]);
    expect(ref!.rect.x).toBeLessThan(axis(start));
    expect(ref!.rect.x + ref!.rect.width).toBeGreaterThan(axis(end));
    expect(svg).not.toContain('class="zenuml-ref-label"');
    expect(layout.messages.some((message) => message.selfLoop)).toBe(false);
  });

  it('fits the measured monospace alias in a participant box', async () => {
    const { layout, svg } = await renderZenumlForTest(nightlyFixture('label-syntax-compat'));
    const participant = layout.participants.find(({ id }) => id === 'B')!;
    expect(participant.width).toBeGreaterThanOrEqual(participant.labelBox.width + 8);
    expect(svg).toMatch(/font-family="monospace">alias \*\*bold\*\* _ital_<\/tspan>/u);
  });

  it('pads both sides of the shifted body of a title-only Ref', async () => {
    const { layout, svg } = await renderZenumlForTest(
      'zenuml\nCaller A Middle B Outside\nCaller.run() {\nref ("Shipping Flow")\nB.next()\n}'
    );
    const [ref] = layout.refs;
    const leftInset = ref!.coreFragment!.refContentInset!;
    const widthNeeded = ref!.labelBox.width + Math.abs(leftInset - 8) + 16;
    expect(ref?.participants).toEqual([]);
    expect(ref!.rect.width).toBeGreaterThanOrEqual(widthNeeded);
    expect(svg).toMatch(/class="zenuml-ref-label"[^>]*>Shipping Flow<\/text>/u);
    expect(layout.messages.map(({ label }) => label)).toEqual(['run()', 'next()']);
  });

  it('prints Unicode emoji and preserves a quoted shortcode in the Ref body', async () => {
    const { layout, svg } = await renderZenumlForTest(nightlyFixture('ref-emoji'));
    expect(layout.refs[0]).toMatchObject({
      label: '🚀 [rocket] Checkout',
      participants: ['OrderService', 'Warehouse'],
    });
    expect(layout.messages.map(({ label }) => label)).toEqual(['start', 'shipped()']);
    expect(svg).toMatch(/class="zenuml-ref-label"[^>]*>🚀 \[rocket\] Checkout<\/text>/u);
  });

  it('draws a commented Ref between its endpoints and keeps the same-line and later messages', async () => {
    const { layout, model } = await renderZenumlForTest(
      nightlyFixture('ref-comment-and-continuation')
    );
    expect(model.statements[1]).toMatchObject({
      kind: 'ref',
      label: 'Shipping Flow',
      participants: ['OrderService', 'Warehouse'],
      comment: 'Fulfil the order\nCheck stock',
    });
    expect(layout.participants.map(({ id }) => id)).toEqual([
      'Storefront',
      'OrderService',
      'Stockroom',
      'Warehouse',
      'Carrier',
    ]);
    const [ref] = layout.refs;
    const [note] = layout.comments;
    const axis = (id: string): number => layout.participants.find((p) => p.id === id)!.centerX;
    const left = ref!.rect.x;
    const right = left + ref!.rect.width;
    expect(left).toBeGreaterThan(axis('Storefront'));
    expect(left).toBeLessThan(axis('OrderService'));
    expect(right).toBeGreaterThan(axis('Warehouse'));
    expect(right).toBeLessThan(axis('Carrier'));
    expect(note!.rect.y + note!.rect.height).toBeLessThanOrEqual(ref!.rect.y);
    expect(layout.messages.map(({ from, to, label }) => [from, to, label])).toEqual([
      ['Storefront', 'OrderService', 'start'],
      ['OrderService', 'Warehouse', 'dispatch()'],
      ['Warehouse', 'Carrier', 'hand off'],
    ]);
    expect(ref!.rect.y + ref!.rect.height).toBeLessThan(layout.messages[1]!.y);
    expect(layout.messages[1]!.y).toBeLessThan(layout.messages[2]!.y);
  });

  it('projects late aliases in Core rendering while preserving the native model', async () => {
    const source = 'zenuml\nA->B: go\nA as "Gateway"\nref ("Shipment", A, B)';
    const { svg, layout, model } = await renderZenumlForTest(source);
    expect(svg).toContain('zenuml-fragment-ref');
    expect(layout.refs[0]).toMatchObject({ label: 'Shipment', participants: ['A', 'B'] });
    expect(layout.messages.map(({ label }) => label)).toEqual(['go', 'A', 'Gateway']);
    expect(model.participants.find(({ id }) => id === 'A')?.label).toBe('Gateway');
    expect(model.statements.at(-1)).toMatchObject({
      kind: 'ref',
      label: 'Shipment',
      participants: ['A', 'B'],
    });
    expect(zenuml.configDefaults).toEqual({
      useMaxWidth: true,
      mirrorActors: false,
      actorMargin: 20,
      showSequenceNumbers: true,
    });
  });

  it('draws typed assignment labels on nested calls and creations in the Core SVG', async () => {
    const { svg, layout } = await renderZenumlForTest(
      'zenuml\nA.run() {\n  Receipt r = B.buy()\n  Invoice inv = new Invoice()\n  Receipt s = work()\n}'
    );
    expect(
      layout.messages
        .filter(({ implicitReturn }) => implicitReturn)
        .map(({ label, returnType }) => [label, returnType])
    ).toEqual([
      ['r', 'Receipt'],
      ['inv', 'Invoice'],
    ]);
    expect(svg).toContain('r<tspan dx="4">:</tspan><tspan dx="4">Receipt</tspan>');
    expect(svg).toContain('inv<tspan dx="4">:</tspan><tspan dx="4">Invoice</tspan>');
    expect(svg).toMatch(
      /<tspan>s:Receipt<\/tspan><tspan x="[^"]+">=<\/tspan><tspan x="[^"]+">work\(\)<\/tspan>/u
    );
  });

  it('uses the complete checked Actor path for plain, emoji and Starter icons', async () => {
    const plain = await renderZenumlForTest(
      'zenuml\n@Actor A\n@Boundary B\n@Database DB\nA->B: go'
    );
    const emoji = await renderZenumlForTest(
      'zenuml\n@Actor [eyes] A\n@Database [fire] DB\nA->DB: go'
    );
    const starter = await renderZenumlForTest('zenuml\nA.run()');
    for (const { svg } of [plain, emoji, starter]) {
      expect(svg).toContain('d="M15.55,4.2C15.55,5.19');
      expect(svg).toContain('d="M6.55,11.22L17.2,11.21M11.75,8.07');
      expect(() => assertInert(svg)).not.toThrow();
    }
    expect(plain.svg).toContain('stroke-width="4.21"');
    expect(plain.svg).toContain('viewBox="0 0 101 78"');
    expect(plain.svg).toContain('cx="12" cy="4.5" rx="9.75" ry="2.75"');
    expect(emoji.svg).toContain('>👀</text>');
  });

  it('preserves a typed starter and a branded participant icon slot', async () => {
    const source = 'zenuml\n@Actor Client\n@EC2 <<svc>> Backend\n@Starter(Client)\nBackend.run()';
    const output = await renderZenumlForTest(source);
    expect(output.svg).toContain('zenuml-kind-actor');
    expect(output.svg).not.toContain('>@EC2<');
    const diagram = output.layout;
    expect(diagram.participants[1]).toMatchObject({ id: 'Backend', reservedIcon: true });
  });

  it.each([
    ['strict', 'default'],
    ['stricter', 'dark'],
  ] as const)(
    'leaves vendor icon slots empty at %s security with the %s theme',
    async (securityLevel, theme) => {
      const { svg, themeStyle } = await renderZenumlForTest(
        'zenuml\n@EC2 A\n@Lambda B\n@VPC C\n@RDS D\n@AzureFunction E\n@IAM F\nA->B: go',
        { config: { theme }, securityLevel, tree: theme === 'dark' }
      );
      expect(svg).not.toMatch(/zenuml-default-brand-icon|zenuml-participant-icon|linearGradient/);
      expect(svg).not.toMatch(/<image\b|data:image/i);
      assertInert(svg, { themeStyle });
    }
  );

  it('prefers a checked architecture icon from a registered ZenUML pack', async () => {
    const pack = {
      prefix: 'zenuml',
      icons: {},
      zenumlArtwork: {
        ec2: {
          viewBox: [0, 0, 24, 24],
          nodes: [{ tag: 'path', attrs: { d: 'M1 1H17V17Z', fill: '#123456' } }],
        },
      },
    };
    const { svg, themeStyle } = await renderZenumlForTest('zenuml\n@EC2 A\nA.run()', {
      securityLevel: 'strict',
      iconPacks: {
        names: () => ['zenuml'],
        state: () => 'ready',
        get: () => pack,
        error: () => undefined,
      },
    });
    expect(svg).toContain('d="M1,1L17,1L17,17Z" fill="#123456"');
    expect(svg).not.toContain('zenuml-default-brand-icon');
    assertInert(svg, { themeStyle });
  });

  it('uses the comment font for literal inline code', async () => {
    const { svg } = await renderZenumlForTest('zenuml\n// `GET **raw**`\nA->B: request');
    const comment = /<text class="zenuml-comment-text comment-text".*?<\/text>/.exec(svg)?.[0];
    expect(comment).toContain('<tspan dx="2" fill="var(--_zft)">GET **raw**</tspan>');
    expect(comment).not.toContain('<tspan dx="2"/>');
    expect(comment).not.toContain('font-family');
  });

  it('paints safe backgrounds behind inline code without duplicating text', async () => {
    const source = 'zenuml\n// Open `POST /orders` then `**raw**`\nA->B: request';
    const { svg } = await renderZenumlForTest(source);
    const boxes = svg.match(/<rect class="zenuml-comment-code"[^>]*>/g);
    expect(boxes).toHaveLength(2);
    expect(boxes?.every((box) => box.includes('height="20" rx="2"'))).toBe(true);
    expect(svg.indexOf('class="zenuml-comment-code"')).toBeLessThan(
      svg.indexOf('class="zenuml-comment-text')
    );
    expect(svg).toMatch(/<tspan[^>]*fill="var\(--_zft\)"[^>]*>POST \/orders<\/tspan>/);
    expect(svg.match(/\*\*raw\*\*/g)).toHaveLength(1);
    const dark = await renderZenumlForTest(source, { config: { theme: 'dark' } });
    expect(dark.svg).toContain('class="zenuml-comment-code"');
  });

  it('keeps empty message and section labels in the Core content coordinate system', async () => {
    const result = await renderZenumlForTest(
      'zenuml\nA->B: go\nref (Shipment, A, B)\n""\nA.run(items[0], next)\ntry {} catch',
      { allowErrors: true }
    );
    const emptyLabels = result.svg.match(
      /<text [^>]*transform="translate\(0,34\)"[^>]*(?:\/>|><\/text>)/g
    );
    expect(emptyLabels).toHaveLength(3);
    expect(emptyLabels?.some((el) => el.includes('text-anchor="middle"'))).toBe(true);
    expect(emptyLabels?.some((el) => el.includes('fragment-section-label'))).toBe(true);
  });

  it('draws activation corners relative to the Core content origin', async () => {
    const result = await renderZenumlForTest('zenuml\nA.run() { B.check() }');
    const first = [...result.layout.activations].sort((a, b) => a.rect.y - b.rect.y)[0]!;
    const activation = /<rect class="zenuml-activation[^>]+>/u.exec(result.svg)?.[0];
    expect(result.svg).toContain('class="zenuml-activations" transform="translate(0,34)"');
    expect(activation).toContain(`x="${first.rect.x + 0.5}" y="${first.rect.y + 0.5 - 34}"`);
  });

  it('removes only outer divider delimiters and preserves whitespace semantics', async () => {
    const result = await renderZenumlForTest('zenuml\n== Separator ==');
    const divider = result.layout.dividers[0]!;
    const color = checkColor('#666')!;
    for (const [label, expected] of [
      ['== Order = ready ==', 'Order = ready'],
      ['==\u00a0= ready=', '= ready'],
      ['  == preserved ==  ', '== preserved =='],
      ['====', ''],
      ['Regular label', 'Regular label'],
    ] as const) {
      const writer = streamWriter();
      writer.open('svg');
      renderCoreDivider(writer, { ...divider, label }, { border: color, fill: color, text: color });
      writer.close();
      const svg = writer.finish();
      const text = /<text [^>]*>([^<]*)<\/text>/u.exec(svg)?.[1] ?? '';
      expect(text).toBe(expected);
    }
  });

  it('draws exactly one box for the implicit starter', async () => {
    const res = await renderZenumlForTest('zenuml\nA.m()');
    const boxes = res.svg.match(/class="zenuml-actor-box"/g);
    expect(boxes).toHaveLength(2);
    expect(res.svg).toContain('class="zenuml-starter"');
  });

  it('keeps the frame and participant border configurable', async () => {
    const res = await renderZenumlForTest('zenuml\nA->B: ok', {
      config: { themeVariables: { zenumlFrameBorder: '#316593', zenumlActorStrokeWidth: 2 } },
    });
    expect(res.svg).toContain('#316593');
    expect(res.svg).toContain('--mermaid-zenumlActorStrokeWidth,2px');
  });

  it('renders well-formed inert SVG with valid viewBox, no NaN, and deterministic output', async () => {
    const first = await renderZenumlForTest(BASIC);
    const second = await renderZenumlForTest(BASIC);
    expect(first.svg).toBe(second.svg);
    expect(first.svg).toContain('<svg ');
    expect(first.svg).toContain('class="mermaid mermaid-zenuml"');
    expect(first.svg).not.toContain('NaN');
    expect(first.svg).not.toContain('<marker');
    expect(first.svg).not.toContain('<defs');
    expect(first.svg).toMatch(/viewBox="-?\d+ -?\d+ [1-9]\d* [1-9]\d*"/);
    assertInert(first.svg, { gradient: first.gradient, themeStyle: first.themeStyle });
  });

  it('renders all participant kinds, groups, fragments, refs, dividers, comments, and accessibility tags', async () => {
    const res = await renderZenumlForTest(RICH_DIAGRAM);
    expect(res.warnings).toEqual([]);
    expect(res.svg).not.toContain('NaN');
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });

    expect(res.svg).toContain('<title id="mermaid-0-title">Payment sequence</title>');
    expect(res.svg).toContain(
      '<desc id="mermaid-0-desc">Shows user checkout across services</desc>'
    );
    expect(res.svg).toContain('Payment Flow');
    expect(res.svg).toContain('zenuml-group');
    expect(res.svg).toContain('zenuml-fragment-alt');
    expect(res.svg).toContain('zenuml-fragment-ref');
    expect(res.svg).toContain('zenuml-divider');
    expect(res.svg).toContain('zenuml-comment');
    expect(res.svg).toContain('zenuml-activation');
    expect(res.svg).toContain('zenuml-kind-actor');
    expect(res.svg).toContain('zenuml-kind-boundary');
    expect(res.svg).toContain('zenuml-kind-control');
    expect(res.svg).toContain('zenuml-kind-entity');
    expect(res.svg).toContain('zenuml-kind-database');
    expect(res.svg).toContain('zenuml-kind-collections');
    expect(res.svg).toContain('zenuml-kind-queue');
    expect(res.svg).toContain('zenuml-kind-cloud');
    expect(res.svg).toContain('data-ast="');
    expect(res.svg).toContain('data-id="');
  });

  it('emits CSS variable aliases for all ZenUML color variables', async () => {
    const res = await renderZenumlForTest(BASIC);
    const colorAliases = Object.values(THEME_VARIABLES)
      .filter((def) => def.kind === 'color')
      .map((def) => def.alias);
    for (const alias of colorAliases) {
      expect(res.svg, `missing alias --_${alias}`).toContain(`--_${alias}:`);
    }
  });

  it('supports useMaxWidth: false, mirrorActors: true, and showSequenceNumbers: true', async () => {
    const res = await renderZenumlForTest(BASIC, {
      config: {
        zenuml: {
          useMaxWidth: false,
          mirrorActors: true,
          showSequenceNumbers: true,
        },
      },
    });
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
    expect(res.svg).not.toContain('width="100%"');
    expect(res.svg).toMatch(/width="[1-9]\d*" height="[1-9]\d*"/);
    expect(res.svg).toContain('zenuml-participant-bottom');
    expect(res.svg).toContain('zenuml-seq-num-badge');
    expect(res.svg).toContain('>1.1.1<');
  });

  it.each([
    ['default', '0.06'],
    ['dark', '0.06'],
  ] as const)('resolves sequence badge opacity for the %s theme', async (theme, opacity) => {
    const res = await renderZenumlForTest('zenuml\nA->B: go', {
      config: {
        theme,
        themeVariables: { zenumlSequenceColor: '#ffb347' },
        zenuml: { showSequenceNumbers: true },
      },
    });
    const badge = /<rect [^>]*class="zenuml-seq-num-badge"[^>]*>/.exec(res.svg)?.[0];
    expect(badge).toContain(`fill-opacity="${opacity}"`);
    expect(badge).toContain('fill="var(--_zsq)"');
    expect(res.svg).toContain('--_zsq:var(--mermaid-zenumlSequenceColor,#ffb347)');
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
  });

  it.each([
    'redux-color',
    'classic',
    'classic-dark',
    'neo',
    'default',
    'dark',
  ] as readonly ThemeName[])('renders cleanly under theme %s', async (themeName) => {
    const res = await renderZenumlForTest(RICH_DIAGRAM, { config: { theme: themeName } });
    expect(res.svg).not.toContain('NaN');
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
  });

  it('renders an empty ZenUML diagram safely', async () => {
    const res = await renderZenumlForTest('zenuml\n');
    expect(res.svg).not.toContain('NaN');
    assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
  });

  it('accepts safe author colours and drops unsafe ones with STYLE_VALUE_DROPPED', async () => {
    const src = `zenuml
      Alice #E0F7FA
      Bob
      Alice->Bob: hi`;
    const ok = await renderZenumlForTest(src);
    expect(ok.warnings).toEqual([]);
    expect(ok.svg).toContain('fill="#E0F7FA"');

    const unsafeModel = {
      ...ok.model,
      participants: ok.model.participants.map((p) =>
        p.id === 'Alice' ? { ...p, color: 'javascript:alert(1)' } : p
      ),
    };
    const dropped = await renderZenumlForTest(unsafeModel, {
      config: { zenuml: { mirrorActors: true } },
    });
    expect(dropped.warnings.filter((w) => w.code === 'STYLE_VALUE_DROPPED')).toHaveLength(1);
    assertInert(dropped.svg, { gradient: dropped.gradient, themeStyle: dropped.themeStyle });
  });

  it('preserves AST data-ast round-trip for participants, groups, messages, fragments, refs, and dividers', async () => {
    const res = await renderZenumlForTest(RICH_DIAGRAM);
    for (const p of res.model.participants) {
      expect(res.svg).toContain(`data-ast="${p.ast}"`);
    }
    for (const g of res.model.groups) {
      expect(res.svg).toContain(`data-ast="${g.ast}"`);
    }
    for (const m of res.layout.messages) {
      expect(res.svg).toContain(`data-ast="${esc(m.ast)}"`);
    }
    for (const f of res.layout.fragments) {
      expect(res.svg).toContain(`data-ast="${f.ast}"`);
    }
    for (const r of res.layout.refs) {
      expect(res.svg).toContain(`data-ast="${r.ast}"`);
    }
    for (const d of res.layout.dividers) {
      expect(res.svg).toContain(`data-ast="${d.ast}"`);
    }
  });
});

it('paints a Core group color directly and keeps its database alias', async () => {
  const res = await renderZenumlForTest(
    'zenuml\ngroup Backend #F5F5F5 {\n @Database D as "Orders DB"\n A\n}\nA->D: <request>'
  );
  const outline = /<rect[^>]*class="zenuml-group-rect group-outline"[^>]*\/>/.exec(res.svg)?.[0];
  expect(outline).toContain('fill="#F5F5F5"');
  expect(outline).not.toContain('fill-opacity');
  expect(res.svg).toContain('Orders DB');
  expect(res.svg).toContain('&lt;request');
  assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
});

it('draws a Core self return with the return icon and no call arrow', async () => {
  const res = await renderZenumlForTest('zenuml\nA.run() {\n selfCall() { return result }\n}');
  const fragment = /class="zenuml-message zenuml-message-return"[\s\S]*?return-label/.exec(
    res.svg
  )?.[0];
  expect(fragment).toContain('return-icon');
  expect(fragment).not.toContain('zenuml-message-line');
  assertInert(res.svg, { gradient: res.gradient, themeStyle: res.themeStyle });
});

const GROUP_CHECKOUT = `zenuml
title Order Checkout
@Actor Customer as "Web User"
@Boundary Gateway as "API Gateway"
group Backend COLOR {
  OrderService
  @Database OrdersDB as "Orders DB"
}
Customer->Gateway: POST /orders
Gateway.submit(cart) {
  OrderService.save(cart) {
    OrdersDB.insert(cart)
    return orderId
  }
  return receipt
}
Gateway->Customer: 201 Created`;

function labeledText(svg: string, text: string): string | undefined {
  return Array.from(svg.matchAll(/<text\b[^>]*>[^<]*<\/text>/g), (match) => match[0]).find((tag) =>
    tag.endsWith(`>${esc(text)}</text>`)
  );
}

it.each([
  ['dark', '#F5F5F5', 'black'],
  ['default', '#111', 'white'],
  ['dark', '#fffe', 'black'],
])('corrects marks and preserves theme ink at edges in %s over %s', async (theme, fill, ink) => {
  const { svg, gradient, themeStyle } = await renderZenumlForTest(
    GROUP_CHECKOUT.replace('COLOR', fill),
    { config: { theme } }
  );
  expect(labeledText(svg, 'Backend')).toContain(`fill="${ink}"`);
  expect(labeledText(svg, 'insert(cart)')).toContain(`fill="${ink}"`);
  expect(labeledText(svg, '2.1.1')).toContain(`fill="${ink}"`);
  expect(labeledText(svg, 'save(cart)')).toContain(`drop-shadow(0 1px 0 ${ink})`);
  expect(labeledText(svg, '201 Created')).toContain('fill="var(--_zmt)"');
  expect(labeledText(svg, '201 Created')).not.toContain('filter');
  expect(svg).toMatch(new RegExp(`data-id="OrdersDB"[^>]*stroke="${ink}"`));
  expect(svg).not.toContain('group-title-bg');
  assertInert(svg, { gradient, themeStyle });
});

it('keeps layout and theme ink on plain groups and on a weak tint', async () => {
  const plain = await renderZenumlForTest(GROUP_CHECKOUT.replace('COLOR', ''), {
    config: { theme: 'dark' },
  });
  const tint = await renderZenumlForTest(GROUP_CHECKOUT.replace('COLOR', '#fff1'), {
    config: { theme: 'dark' },
  });
  expect(plain.svg).toContain('group-title-bg');
  expect(tint.svg).not.toContain('group-title-bg');
  expect(plain.layout.bounds).toEqual(tint.layout.bounds);
  expect(plain.layout.groups[0]?.rect).toEqual(tint.layout.groups[0]?.rect);
  expect(labeledText(plain.svg, 'insert(cart)')).toContain('fill="var(--_zmt)"');
  expect(labeledText(tint.svg, 'insert(cart)')).toContain('fill="var(--_zmt)"');
  expect(labeledText(tint.svg, 'save(cart)')).not.toContain('filter');
});

it('uses the actual composited actor fill for translucent participant colors', async () => {
  const { svg } = await renderZenumlForTest('zenuml\nA #0000001a\nB #ffffff1a\nA->B: ping');
  expect(svg).toContain('class="zenuml-actor-label" data-id="A" fill="black"');
  const dark = await renderZenumlForTest('zenuml\nA #ffffff1a\nA.go()', {
    config: { theme: 'dark' },
  });
  expect(dark.svg).toContain('class="zenuml-actor-label" data-id="A" fill="white"');
});

it('keeps inline code literal and paints one non-overlapping pill per line', async () => {
  const { svg, layout } = await renderZenumlForTest(
    'zenuml\n// Open`POST /orders`\n// `GET /orders`\nA->B: send'
  );
  const note = layout.comments[0]!;
  expect(note.labelBox.lines.map((line) => line.map((run) => run.text).join(''))).toEqual([
    'OpenPOST /orders',
    'GET /orders',
  ]);
  expect(svg).not.toMatch(/<tspan[^>]*dx="[^"]+"[^>]*\/>/);
  expect(svg.match(/class="zenuml-comment-code"/g)).toHaveLength(2);
  expect(note.labelBox.codeBoxes?.[1]?.[0]?.x).toBe(0);
  expect(note.rect.height).toBe(2 * note.lineHeight!);
});

it('keeps wide divider endpoints ordered and its box inside both frame edges', async () => {
  const { svg, layout } = await renderZenumlForTest(
    'zenuml\nA B\n== ' + 'wide '.repeat(40) + '==\nA->B: go'
  );
  expect(layout.bounds.width).toBeGreaterThan(layout.dividers[0]!.labelRect.width);
  const lines = svg.match(/<line class="zenuml-divider-line[^>]+>/g) ?? [];
  expect(lines).toHaveLength(2);
  for (const line of lines)
    expect(Number(/x1="([^"]+)"/.exec(line)?.[1])).toBeLessThanOrEqual(
      Number(/x2="([^"]+)"/.exec(line)?.[1])
    );
});

it('uses the topmost group ink and excludes marks that only touch the left edge', async () => {
  const { layout } = await renderZenumlForTest('zenuml\ngroup Outer #000000 { A B }\nA->B: one');
  const outer = layout.groups[0]!;
  const inside = {
    ...outer,
    color: '#ffffff',
    rect: { ...outer.rect, x: outer.rect.x + 5, width: outer.rect.width - 10 },
  };
  const theme = createTheme(await loadTheme('default'), { diagram: zenuml.theme });
  const x = outer.rect.x;
  const ink = groupInk(theme, [outer, inside])!;
  expect(ink('label', x + 1, x + 2)?.color).toBe('white');
  expect(ink('label', x + 10, x + 12)).toBeUndefined();
  expect(ink('label', x - 5, x - 0.5)).toBeUndefined();
});

it('fits multi-line titles from both title statements and front matter inside the tab', async () => {
  const fromStmt = await renderZenumlForTest(
    `zenuml
  title Order service<br/>Create an order<br/>Version 2
  @Actor Client
  @Boundary OrderController
  Client->OrderController.post(payload) {
    OrderService.create(payload) {
      return order
    }
    return ok
  }`
  );
  const fromFrontMatter = await renderZenumlForTest(
    `---
title: Order service<br/>Create an order<br/>Version 2
---
zenuml
  @Actor Client
  @Boundary OrderController
  Client->OrderController.post(payload) {
    OrderService.create(payload) {
      return order
    }
    return ok
  }`
  );
  const fromFrontMatterBlock = await renderZenumlForTest(
    `---
title: |
  Order service
  Create an order
  Version 2
---
zenuml
  @Actor Client
  @Boundary OrderController
  Client->OrderController.post(payload) {
    OrderService.create(payload) {
      return order
    }
    return ok
  }`
  );
  const fromSingle = await renderZenumlForTest(
    `zenuml
  title Create an order
  @Actor Client
  @Boundary OrderController
  Client->OrderController.post(payload) {
    OrderService.create(payload) {
      return order
    }
    return ok
  }`
  );

  for (const res of [fromStmt, fromFrontMatter, fromFrontMatterBlock]) {
    const tab = res.layout.title!.tabRect!;
    const frameHeader = tab.y + tab.height;
    expect(tab.width).toBeCloseTo(fromSingle.layout.title!.tabRect!.width, 5);
    expect(tab.height).toBeGreaterThan(33);
    const titleEl = /<text[^>]*class="zenuml-title"[\s\S]*?<\/text>/u.exec(res.svg)?.[0] ?? '';
    const ys = [...titleEl.matchAll(/<tspan[^>]* y="([^"]+)"/gu)].map((m) => Number(m[1]));
    expect(ys).toHaveLength(3);
    expect(ys[0]! - res.layout.title!.box.baseline).toBeGreaterThan(tab.y);
    expect(ys[2]!).toBeLessThan(tab.y + tab.height - 1);
    expect(res.svg).toContain(`class="zenuml-activations" transform="translate(0,${frameHeader})"`);
  }
});

it('keeps empty Core text aligned with the grown frame header for multi-line titles', async () => {
  const res = await renderZenumlForTest(
    'zenuml\n  title First<br/>Second\n  A->B: go\n  ""\n  try {} catch',
    { allowErrors: true }
  );
  const tab = res.layout.title!.tabRect!;
  const frameHeader = tab.y + tab.height;
  expect(frameHeader).toBeGreaterThan(34);
  expect(res.svg).toContain(`transform="translate(0,${frameHeader})"`);
});
