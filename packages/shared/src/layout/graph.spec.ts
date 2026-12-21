import { cellProfile, pxProfile } from '@mermaid-js/core/layout';
import { describe, expect, it } from 'vitest';
import { graphSpacing, groupPadding, labelledEdge, sideways } from './graph.ts';

describe('shared layout graph helpers', () => {
  it('identifies sideways directions', () => {
    expect(sideways('LR')).toBe(true);
    expect(sideways('RL')).toBe(true);
    expect(sideways('TB')).toBe(false);
    expect(sideways('BT')).toBe(false);
  });

  it('computes graphSpacing with defaults, config overrides, minRank, and turnedSpacing', () => {
    const none = (): number | undefined => undefined;
    const baseTb = graphSpacing(pxProfile, 'TB', none);
    expect(baseTb).toEqual({ spacing: pxProfile.builder.spacing });

    const withMin = graphSpacing(pxProfile, 'LR', (k) => (k === 'nodeSpacing' ? 30 : 20), 60);
    expect(withMin.spacing).toEqual({
      node: 30,
      rank: 60,
      edge: pxProfile.builder.spacing.edge,
    });
    expect(withMin.turnedSpacing).toBeUndefined();

    // Non-square cell profile produces distinct spacing when turned from LR to TB.
    const cells = cellProfile();
    const cellLr = graphSpacing(cells, 'LR', (k) => (k === 'nodeSpacing' ? 40 : 80));
    expect(cellLr.turnedSpacing).toBeDefined();
    expect(cellLr.turnedSpacing).not.toEqual(cellLr.spacing);
  });

  it('computes groupPadding for titled and untitled groups', () => {
    const b = pxProfile.builder;
    expect(groupPadding(b, false)).toEqual({
      top: b.groupPad,
      right: b.groupPad,
      bottom: b.groupPad,
      left: b.groupPad,
    });
    expect(groupPadding(b, true, 10)).toEqual({
      top: b.titlePad + 10,
      right: b.groupPad,
      bottom: b.groupPad,
      left: b.groupPad,
    });
  });

  it('builds labelledEdge with and without a non-empty label', () => {
    const b = pxProfile.builder;
    expect(labelledEdge(b, 'e1', 'A', 'B', undefined)).toEqual({
      id: 'e1',
      source: 'A',
      target: 'B',
      minLen: 1,
    });
    expect(labelledEdge(b, 'e2', 'A', 'B', { width: 0, height: 12 }, 2)).toEqual({
      id: 'e2',
      source: 'A',
      target: 'B',
      minLen: 2,
    });
    expect(labelledEdge(b, 'e3', 'A', 'B', { width: 20, height: 10 })).toEqual({
      id: 'e3',
      source: 'A',
      target: 'B',
      minLen: 1,
      label: { width: 20 + b.labelPatch.x, height: 10 + b.labelPatch.y },
    });
  });
});
