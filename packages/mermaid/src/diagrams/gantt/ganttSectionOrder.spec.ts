// Regression test for #5732: a numeric section label (e.g. `section 501`)
// must not reorder the section titles.
//
// `categoryHeights` in ganttRenderer.js is a plain object keyed by section
// name, and `vertLabels` iterates `Object.keys(categoryHeights)`. JavaScript
// orders integer-like keys before string keys, so a section named `501`
// was drawn before `ZZ` even though `ZZ` is declared first, while the task
// rows stay in declaration order — the labels ended up attached to the
// wrong sections.
import { beforeAll, describe, expect } from 'vitest';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import { mermaidAPI } from '../../mermaidAPI.js';
import { jsdomIt } from '../../tests/util.js';

const text = `gantt
    title Releases
    dateFormat YYYY-MM

    section ZZ
    Main Development1 :2024-06-01, 10d
    Release Branch: 5d
    Validate  : 1d
    Stage     : 1d
    Release : 1d

    section 501
    Main Development3 :2024-06-15, 10d
    Release Branch: 5d
    Validate  :2d`;

/** Section titles in the order the renderer emitted them. */
function sectionTitles(svg: string): string[] {
  const holder = document.createElement('div');
  holder.innerHTML = svg;
  return [...holder.querySelectorAll('.sectionTitle')].map((el) => (el.textContent ?? '').trim());
}

describe('gantt numeric section labels (#5732)', () => {
  beforeAll(() => {
    addDiagrams();
  });

  jsdomIt('renders section titles in declaration order', async () => {
    const { svg } = await mermaidAPI.render('gantt-section-order', text);
    expect(sectionTitles(svg)).toEqual(['ZZ', '501']);
  });

  jsdomIt('keeps numeric-only section labels in declaration order too', async () => {
    const numeric = `gantt
    dateFormat YYYY-MM

    section 20
    A :2024-06-01, 5d

    section 3
    B :2024-06-01, 5d`;
    const { svg } = await mermaidAPI.render('gantt-section-order-numeric', numeric);
    // Integer-like keys sort numerically in plain objects, so without the
    // fix this comes out ['3', '20'] instead of the declared ['20', '3'].
    expect(sectionTitles(svg)).toEqual(['20', '3']);
  });

  jsdomIt('keeps section titles in declaration order in compact display mode', async () => {
    const compact = `%%{init: {"gantt": {"displayMode": "compact"}}}%%
gantt
    dateFormat YYYY-MM

    section ZZ
    A :2024-06-01, 10d
    B :2024-06-11, 5d

    section 501
    C :2024-06-15, 10d
    D :2024-06-25, 5d`;
    const { svg } = await mermaidAPI.render('gantt-section-order-compact', compact);
    expect(sectionTitles(svg)).toEqual(['ZZ', '501']);
  });

  jsdomIt('renders a section named __proto__ without NaN label positions', async () => {
    const proto = `gantt
    dateFormat YYYY-MM

    section __proto__
    A :2024-06-01, 5d

    section ZZ
    B :2024-06-01, 5d`;
    const { svg } = await mermaidAPI.render('gantt-section-order-proto', proto);
    expect(sectionTitles(svg)).toEqual(['__proto__', 'ZZ']);
    // A plain-object categoryHeights stores no numeric height for
    // `__proto__` (the assignment sets the prototype instead), so the
    // label math reads Object.prototype and produces NaN y positions.
    const holder = document.createElement('div');
    holder.innerHTML = svg;
    for (const el of holder.querySelectorAll('.sectionTitle')) {
      expect(Number(el.getAttribute('y'))).not.toBeNaN();
    }
  });

  jsdomIt('renders a section named __proto__ in compact display mode', async () => {
    const compact = `%%{init: {"gantt": {"displayMode": "compact"}}}%%
gantt
    dateFormat YYYY-MM

    section __proto__
    A :2024-06-01, 10d
    B :2024-06-11, 5d

    section ZZ
    C :2024-06-15, 10d`;
    const { svg } = await mermaidAPI.render('gantt-section-order-proto-compact', compact);
    expect(sectionTitles(svg)).toEqual(['__proto__', 'ZZ']);
  });
});
