// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/nodeshape), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/nodeshape (d2 411e9ce52):
// `TestMirroredPortIndices` and `TestMirroredPortIndicesWithoutColumns` of shape_table_test.go,
// `TestUnknownKindString` and the kind strings of `TestNew` in shape_test.go. The label tiers
// have no Go test of their own; the checks below are worked out from policy.go.
import { describe, expect, it } from 'vitest';
import { positionFromString } from '../label/position.ts';
import {
  BAD,
  GOOD,
  kindString,
  shapeLabelPositionPreferences,
  OK,
  UNIDEAL,
} from './label-policy.ts';
import { mirroredPortIndices } from './ports.ts';
import { KIND_TYPES, newShape, setNumColumns } from './shape.ts';
import type { Shape } from './shape.ts';

function shape(type: string, numColumns = 0): Shape {
  const s = newShape(type, { topLeft: { x: 0, y: 0 }, width: 100, height: 50 }) as Shape;
  setNumColumns(s, numColumns);
  return s;
}

describe('MirroredPortIndices', () => {
  it('has no mirrored ports for a table with rows', () => {
    expect(mirroredPortIndices(shape('Table', 4)).size).toBe(0);
  });

  it('mirrors the centre ports of a table without rows both ways', () => {
    const mirrored = mirroredPortIndices(shape('Table'));
    expect(mirrored.get(1)).toBe(5);
    expect(mirrored.get(5)).toBe(1);
    expect(mirrored.get(7)).toBe(3);
    expect(mirrored.get(3)).toBe(7);
  });

  it('keeps each pair of a shape with its own ports', () => {
    expect([...mirroredPortIndices(shape('Package'))]).toEqual([
      [4, 10],
      [10, 4],
    ]);
  });
});

describe('Kind.String', () => {
  it('names each kind by its D2 type, and an unknown kind by the empty string', () => {
    KIND_TYPES.forEach((type, kind) => expect(kindString(kind)).toBe(type));
    expect(kindString(255)).toBe('');
    expect(kindString(shape('').kind)).toBe('Square');
  });
});

describe('LabelPositionPreferences', () => {
  const at = positionFromString;

  it('gives every kind four tiers that do not share a position', () => {
    for (const type of KIND_TYPES) {
      const s = shape(type);
      const tiers = [GOOD, OK, UNIDEAL, BAD].map((tier) => shapeLabelPositionPreferences(s, tier));
      const all = tiers.flatMap((tier) => [...tier]);
      expect(new Set(all).size, type).toBe(all.length);
      expect(tiers[0]?.size, type).toBeGreaterThan(0);
    }
  });

  it('prefers the centre and the top and bottom middles of a square', () => {
    const good = shapeLabelPositionPreferences(shape('Square'), GOOD);
    expect(good.has(at('INSIDE_MIDDLE_CENTER'))).toBe(true);
    expect(good.has(at('OUTSIDE_TOP_CENTER'))).toBe(true);
    expect(good.has(at('INSIDE_TOP_LEFT'))).toBe(true);
    expect(shapeLabelPositionPreferences(shape('Square'), BAD).size).toBe(0);
  });

  it('puts a person label below it first, and a C4 person label inside', () => {
    expect([...shapeLabelPositionPreferences(shape('Person'), GOOD)]).toEqual([
      at('OUTSIDE_BOTTOM_CENTER'),
    ]);
    expect([...shapeLabelPositionPreferences(shape('C4Person'), GOOD)]).toEqual([
      at('INSIDE_MIDDLE_CENTER'),
    ]);
  });

  it('keeps a page label off its folded corner', () => {
    expect([...shapeLabelPositionPreferences(shape('Page'), BAD)].sort()).toEqual(
      [at('INSIDE_TOP_RIGHT'), at('OUTSIDE_RIGHT_TOP')].sort()
    );
  });
});
