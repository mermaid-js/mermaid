import type { Warning } from '@mermaid-js/core';
import type { ResolvedConfig } from '@mermaid-js/core/config';
import { describe, expect, it } from 'vitest';
import { groupTitlePositions, titleGroup, type GroupTitleOptions } from './group-title-position.ts';

const FLOW: GroupTitleOptions = {
  type: 'flowchart',
  bottom: true,
  own: { key: 'titlePosition', noun: 'subgraph' },
};
const STATE: GroupTitleOptions = { type: 'state', bottom: false };

/** Config as diagram text can give it: the resolver checks no value types. */
const config = (c: Record<string, unknown>) => c as ResolvedConfig;

function read(c: Record<string, unknown>, options: GroupTitleOptions) {
  const warnings: Warning[] = [];
  const at = groupTitlePositions(config(c), options, (w) => {
    warnings.push(w);
  });
  return { at, warnings };
}

const own = (value: unknown) => ({ value, id: 'g', ast: 'ast-g' });

describe('groupTitlePositions (D899)', () => {
  it('is unset with nothing set', () => {
    const { at, warnings } = read({}, FLOW);
    expect(at()).toBeUndefined();
    expect(at(own(undefined))).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it("takes a group's own value, then the type's key, then the top-level key", () => {
    const all = { groupTitlePosition: 'top-right', flowchart: { groupTitlePosition: 'top-left' } };
    expect(read(all, FLOW).at(own('bottom-center'))).toEqual({ titlePosition: 'bottom-center' });
    expect(read(all, FLOW).at(own(undefined))).toEqual({ titlePosition: 'top-left' });
    expect(read({ groupTitlePosition: 'top-right' }, FLOW).at()).toEqual({
      titlePosition: 'top-right',
    });
    // Another type's key does not apply.
    expect(read({ class: { groupTitlePosition: 'top-left' } }, FLOW).at()).toBeUndefined();
  });

  it('ignores a config value that is not a position, with one warning, for the next level', () => {
    const { at, warnings } = read(
      { groupTitlePosition: 'top-right', flowchart: { groupTitlePosition: 'middle' } },
      FLOW
    );
    expect(at()).toEqual({ titlePosition: 'top-right' });
    expect(at(own(undefined))).toEqual({ titlePosition: 'top-right' });
    expect(warnings).toEqual([
      {
        code: 'FLOWCHART_CONFIG_IGNORED',
        message:
          'Ignored flowchart.groupTitlePosition: it is not one of top-left, top-center, top-right, bottom-left, bottom-center, bottom-right, auto; using top-right',
        path: 'flowchart.groupTitlePosition',
      },
    ]);
  });

  it("ignores a group's own value that is not a position, with a warning each time", () => {
    const { at, warnings } = read({ flowchart: { groupTitlePosition: 'top-left' } }, FLOW);
    expect(at(own('sideways'))).toEqual({ titlePosition: 'top-left' });
    expect(warnings).toEqual([
      {
        code: 'FLOWCHART_TITLE_POSITION',
        message:
          'Ignored titlePosition of subgraph "g": it is not one of top-left, top-center, top-right, bottom-left, bottom-center, bottom-right, auto; using top-left',
        astIds: ['ast-g'],
      },
    ]);
  });

  it('reads no own value for a type whose groups carry none', () => {
    const { at, warnings } = read({ state: { groupTitlePosition: 'top-left' } }, STATE);
    expect(at(own('top-right'))).toEqual({ titlePosition: 'top-left' });
    expect(at(own('sideways'))).toEqual({ titlePosition: 'top-left' });
    expect(warnings).toEqual([]);
  });

  it('does not validate the top-level key when the type key is valid', () => {
    const state = read(
      { groupTitlePosition: 'bottom-center', state: { groupTitlePosition: 'top-left' } },
      STATE
    );
    expect(state.at()).toEqual({ titlePosition: 'top-left' });
    expect(state.warnings).toEqual([]);

    const flow = read(
      { groupTitlePosition: 'middle', flowchart: { groupTitlePosition: 'top-left' } },
      FLOW
    );
    expect(flow.at()).toEqual({ titlePosition: 'top-left' });
    expect(flow.warnings).toEqual([]);
  });

  it('ignores a bottom position where titles sit at the top, with the type in the code', () => {
    const { at, warnings } = read(
      { groupTitlePosition: 'bottom-left', state: { groupTitlePosition: 'bottom-center' } },
      STATE
    );
    expect(at()).toBeUndefined();
    expect(warnings.map((w) => [w.code, w.path])).toEqual([
      ['STATE_CONFIG_IGNORED', 'groupTitlePosition'],
      ['STATE_CONFIG_IGNORED', 'state.groupTitlePosition'],
    ]);
    expect(warnings[0]!.message).toBe(
      'Ignored groupTitlePosition: it is not one of top-left, top-center, top-right, auto; using the default'
    );
    expect(read({ state: { groupTitlePosition: 'top-right' } }, STATE).at()).toEqual({
      titlePosition: 'top-right',
    });
  });
  it('puts an auto title on the ladder, which ends at the bottom where the type has bottom titles', () => {
    const top = { groupTitlePosition: 'auto' };
    expect(read(top, FLOW).at()).toEqual({ titleLadder: 'bottom-center' });
    expect(read(top, STATE).at()).toEqual({ titleLadder: 'top-right' });
    expect(read({ flowchart: top }, FLOW).at()).toEqual({ titleLadder: 'bottom-center' });
    expect(read(top, FLOW).warnings).toEqual([]);
  });

  it("keeps a group's own position under auto, and takes its own auto over a position", () => {
    const auto = read({ groupTitlePosition: 'auto' }, FLOW);
    expect(auto.at(own('top-right'))).toEqual({ titlePosition: 'top-right' });
    const fixed = read({ flowchart: { groupTitlePosition: 'bottom-left' } }, FLOW);
    expect(fixed.at(own('auto'))).toEqual({ titleLadder: 'bottom-center' });
    // The next group is read alone: nothing of the one before is kept.
    expect(fixed.at(own(undefined))).toEqual({ titlePosition: 'bottom-left' });
  });

  it('names auto as what an ignored value falls back to', () => {
    const { at, warnings } = read(
      { groupTitlePosition: 'auto', flowchart: { groupTitlePosition: 'middle' } },
      FLOW
    );
    expect(at()).toEqual({ titleLadder: 'bottom-center' });
    expect(warnings.map((w) => w.message)).toEqual([
      'Ignored flowchart.groupTitlePosition: it is not one of top-left, top-center, top-right, bottom-left, bottom-center, bottom-right, auto; using auto',
    ]);
  });
});

describe('titleGroup', () => {
  const padding = { top: 30, right: 8, bottom: 8, left: 8 };

  it('gives a group with a label its title and its place', () => {
    const group = titleGroup({ id: 'g', padding }, { width: 40, height: 12 }, () => ({
      titleLadder: 'bottom-center',
    }));
    expect(group).toEqual({
      id: 'g',
      padding,
      title: { width: 40, height: 12 },
      titleLadder: 'bottom-center',
    });
  });

  it('leaves a group whose label has no height as it is, and reads no place', () => {
    let reads = 0;
    const group = titleGroup({ id: 'g', padding }, { width: 0, height: 0 }, () => {
      reads++;
      return { titlePosition: 'top-left' };
    });
    expect(group).toEqual({ id: 'g', padding });
    expect(reads).toBe(0);
  });
});
