// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Branches of step_paths.go, sequence.go and cluster_discovery.go (d2 411e9ce52) that the random
// differential reaches but whose results it rarely tells apart: where a step covers a caption
// (`stepCoversDecoration`, both modes, at its edges), the band of a side caption whose text is
// long or not ASCII (`StepDecorations`, which counts UTF-8 bytes), and ancestry through a
// cluster or sequence vessel (`clusterIsDescendantOfGuarded`). Go has no test of them; the
// values are what Go returns at that commit, printed by
// tools/tala-oracle/overlay/grouping_values_test.go.txt.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { positionFromString } from '../label/position.ts';
import type { Cluster } from '../layoutgraph/cluster.ts';
import { addNewNodeToContainer, newGraph } from '../layoutgraph/graph.ts';
import { stepDecorations } from '../layoutgraph/node-sequences.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Sequence } from '../layoutgraph/sequence.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { clusterIsDescendantOfGuarded } from './cluster-discovery.ts';
import { stepCoversDecoration } from './step-geometry.ts';

describe('stepCoversDecoration', () => {
  // x, width, height, box x, y, width, height; Go's result in full-cover and partial mode.
  const GO: [number, number, number, number, number, number, number, boolean, boolean][] = [
    [0, 100, 40, 20, 0.5, 40, 10, false, true],
    [0, 100, 40, 21, 1, 40, 10, true, true],
    [0, 100, 40, 10, -10, 20, 10, false, false],
    [0, 100, 40, 10, 40, 20, 10, false, false],
    [0, 100, 40, 90, 15, 20, 10, false, true],
    [0, 20, 40, 5, 5, 4, 4, false, true],
  ];
  it.each(GO)(
    'step at %s, %s by %s, box at (%s, %s) %s by %s',
    (x, w, h, bx, by, bw, bh, full, part) => {
      const box = { topLeft: newPoint(bx, by), width: bw, height: bh };
      expect(stepCoversDecoration(x, w, h, box, true)).toBe(full);
      expect(stepCoversDecoration(x, w, h, box, false)).toBe(part);
    }
  );
});

describe('the band of a side caption (StepDecorations)', () => {
  const GO: [string, number[] | undefined][] = [
    [`${'日'.repeat(340)}  x`, [115, 17.5, 380, 5]],
    [`${'日'.repeat(341)}  x`, undefined],
    [`${'日'.repeat(342)}  x`, undefined],
    ['é  x', [115, 17.5, 380, 5]],
    ['日本  語', [115, 17.5, 380, 5]],
  ];
  it.each(GO)('%#: Go gives %j', (text, want) => {
    const node = newNode(9, 100, 40);
    const position = positionFromString('OUTSIDE_RIGHT_MIDDLE');
    node.label = { text, position, width: 400, height: 10, positionFixed: false };
    const body = { topLeft: newPoint(0, 0), width: 100, height: 40 };
    const { box } = stepDecorations(node, body)[0];
    const got =
      box.topLeft === undefined ? undefined : [box.topLeft.x, box.topLeft.y, box.width, box.height];
    expect(got).toEqual(want);
  });
});

describe('clusterIsDescendantOfGuarded through a vessel', () => {
  it('climbs from a member to its cluster or sequence vessel, as Go does', () => {
    const g = newGraph();
    const container = newNode(1, 100, 100);
    addNewNodeToContainer(g, undefined, container);
    const clusterMember = newNode(2, 10, 10);
    const sequenceMember = newNode(3, 10, 10);
    const clusterVessel = newNode(4, 10, 10);
    const sequenceVessel = newNode(5, 10, 10);
    addNewNodeToContainer(g, container, clusterVessel);
    addNewNodeToContainer(g, container, sequenceVessel);
    clusterMember.cluster = { vessel: clusterVessel } as Cluster;
    sequenceMember.sequence = { vessel: sequenceVessel } as Sequence;
    const guard = new WorkGuard('values', MAX_ENGINE_WORK_UNITS);
    for (const member of [clusterMember, sequenceMember]) {
      expect(clusterIsDescendantOfGuarded(member, container, guard)).toBe(true);
      expect(clusterIsDescendantOfGuarded(member, undefined, guard)).toBe(true);
    }
  });
});
