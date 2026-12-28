import { tableMeasurer } from '@mermaid-js/core/text';
import { describe, expect, it } from 'vitest';
import { createRenderHarness } from '@mermaid-js/shared/testing/render-harness';
import { zenuml } from '../plugin.ts';

const render = createRenderHarness(zenuml, { below: { zenuml: zenuml.configDefaults } });
const calls = Array.from({ length: 20 }, (_, i) => `v${i} = C.f() {}`).join('\n');
const ctor = `A.run() {
  B b = new B() {
    opt {
      ${calls}
    }
    C->D: insideAfter
  }
  A->D: outsideAfter
}`;
const bare = 'try { A->B: work\n} catch {}';
const result = `try {
  result = A.run() {
    ${calls}
  }
} catch (e) {}`;
const divider = (pair: string) => `A B C D E F G
if(x) {
  == note ==
  ${pair}: ping
}`;
const assignment = 'A.run() { veryVeryVeryVeryVeryLongAssignmentName = work() }';

describe('ZenUML SVG placement', () => {
  it('keeps the constructor body above its return and the next sibling', async () => {
    const { layout } = await render('zenuml\n' + ctor);
    const inside = layout.messages.find((m) => m.label === 'insideAfter')!;
    const outside = layout.messages.find((m) => m.label === 'outsideAfter')!;
    const create = layout.messages.find((m) => m.kind === 'create')!;
    const bar = layout.activations.find((a) => a.ast === create.ast)!.rect;
    const returned = layout.messages.find((m) => m.ast === create.ast && m.implicitReturn)!;
    expect(inside.y).toBeLessThan(outside.y);
    expect(bar.y + bar.height).toBeGreaterThan(inside.y);
    expect(returned.y).toBeGreaterThan(inside.y);
    expect(returned.y).toBeLessThan(outside.y);
  });

  it.each([
    ['work', bare],
    ['result', result],
  ])('places the empty catch below %s', async (label, source) => {
    const { layout } = await render('zenuml\n' + source);
    const frame = layout.fragments[0]!;
    const separator = frame.sections[0]!;
    expect(separator.kind).toBe('catch');
    expect(separator.y).toBeGreaterThan(layout.messages.find((m) => m.label === label)!.y);
    expect(separator.y).toBeLessThan(frame.rect.y + frame.rect.height);
  });

  it.each(['A->B', 'F->G'])('paints the divider inside the frame around %s', async (pair) => {
    const { svg, layout } = await render('zenuml\n' + divider(pair));
    const frame = layout.fragments[0]!.rect;
    const box = /<rect [^>]*class="zenuml-divider-box [^>]*>/.exec(svg)![0];
    const x = Number(/ x="([^"]+)"/.exec(box)![1]);
    const width = Number(/ width="([^"]+)"/.exec(box)![1]);
    expect(x).toBeGreaterThan(frame.x);
    expect(x + width).toBeLessThan(frame.x + frame.width);
    expect(x + width / 2).toBeCloseTo(
      layout.dividers[0]!.labelRect.x + layout.dividers[0]!.labelRect.width / 2,
      1
    );
  });

  it('includes the complete assigned signature when participants are mirrored', async () => {
    const { layout, svg } = await render('zenuml\n' + assignment, {
      config: { zenuml: { mirrorActors: true } },
    });
    expect(layout.mirrorActors).toBe(true);
    const signatureX = Number(/<tspan x="([^"]+)">work\(\)<\/tspan>/.exec(svg)![1]);
    const msg = layout.messages.find((m) => m.selfAssignment)!;
    const right = layout.bounds.x + layout.bounds.width;
    expect(signatureX).toBeLessThan(right);
    expect(msg.fromX + 6 + msg.labelBox.width).toBeLessThanOrEqual(right);
  });
});

describe('group title placement', () => {
  const title = 'ThisIsAnExtremelyLongGroupTitleThatShouldRemainReadable';
  it.each(['A', 'A B'])('fits the painted title and reserves its span for %s', async (members) => {
    const source = `zenuml\ngroup ${title} { ${members} }\nA->${members.at(-1)}: ping`;
    const { layout, svg } = await render(source, {
      config: { themeVariables: { fontSize: '10px' } },
      // One em per character makes the required width independent of installed fonts.
      measurer: { ...tableMeasurer, width: (text, font) => text.length * font.size },
    });
    const group = layout.groups[0]!;
    const size = Number(/class="zenuml-group-label [^"]*"[^>]*font-size="([^"]+)"/.exec(svg)![1]);
    const paintedWidth = title.length * size;
    expect(group.labelBox!.width).toBeCloseTo(paintedWidth);
    expect(group.rect.width).toBeGreaterThan(paintedWidth);
    expect(group.rect.x).toBeGreaterThanOrEqual(layout.bounds.x);
    expect(group.rect.x + group.rect.width).toBeLessThanOrEqual(
      layout.bounds.x + layout.bounds.width
    );
    if (members === 'A B') {
      const [a, b] = layout.participants;
      expect(b!.x + b!.width - a!.x).toBeGreaterThanOrEqual(paintedWidth);
    }
  });
});
