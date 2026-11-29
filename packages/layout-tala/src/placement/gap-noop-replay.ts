// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/gap_noop_replay.go (d2 411e9ce52):
// `gapNoopReplay` and `graphGeometryFingerprint`.
// cspell:ignore replayable

import type { Graph } from '../layoutgraph/graph.ts';
import { GeometryImage } from '../layoutgraph/geometry-image.ts';
import type { WorkGuard } from '../limits/work.ts';

/**
 * Go's `graphGeometryFingerprint`: everything a geometry transaction snapshots and restores
 * (see `GeometryImage`).
 */
class GraphGeometryFingerprint {
  readonly image = new GeometryImage();

  capture(g: Graph): void {
    this.image.capture(g);
  }

  equal(other: GraphGeometryFingerprint): boolean {
    return this.image.equal(other.image);
  }
}

/**
 * Go's `gapNoopReplay`: lets `gapNormalization` skip the outer commit of a node whose
 * gap-reduction operation left the graph exactly as it found it. That covers every node
 * without a connected node ahead (the operation is not even run) and every node whose
 * candidate moves were all rejected or rolled back: most nodes of a large graph.
 *
 * After an operation that changed nothing, the outer commit, `UpdateState` and `Clear` change
 * nothing but what the commit itself does: container re-wrapping, cluster and sequence syncs,
 * the work guard and the rollback point. When such a real commit is accepted and leaves every
 * tracked node box, cluster arrangement, tree orientation and the node order exactly as they
 * were (bit for bit, top-left points included), it ran at a fixed point. Once two real commits
 * in a row have done so with equal work, every following commit after an unchanged operation
 * would charge the same units, be accepted and change nothing again. A replay charges those
 * units to the same guard at once (`add` fails exactly when the steps would, with the same
 * error and final count) and records the acceptance. Every other outcome resets the streak.
 *
 * Go's `&gapNoopReplay{guard: guard, disabled: d}` is `new GapNoopReplay(guard, d)`.
 */
export class GapNoopReplay {
  /** Commits every iteration for real. */
  readonly disabled: boolean;
  readonly guard: WorkGuard | undefined;
  private streak = 0;
  private units = 0;
  replayed = 0;
  private readonly before = new GraphGeometryFingerprint();
  private readonly after = new GraphGeometryFingerprint();

  constructor(guard: WorkGuard | undefined, disabled = false) {
    this.guard = guard;
    this.disabled = disabled;
  }

  /** Go's `enabled`. */
  enabled(): boolean {
    return !this.disabled && this.guard !== undefined;
  }

  /** Go's `replayable`: an outer commit after an unchanged operation can be replayed. */
  replayable(): boolean {
    return this.enabled() && this.streak >= 2;
  }

  /** Go's `replay`: charges one replayed outer commit. */
  replay(): void {
    this.replayed++;
    (this.guard as WorkGuard).add(this.units);
  }

  /** Go's `begin`: records the state at the start of a real iteration. */
  begin(g: Graph): void {
    if (this.enabled()) this.before.capture(g);
  }

  /** Go's `unchangedSinceBegin`: the state is still the one `begin` recorded. */
  unchangedSinceBegin(g: Graph): boolean {
    if (!this.enabled()) return false;
    this.after.capture(g);
    return this.before.equal(this.after);
  }

  /**
   * Go's `finish`: records a real outer commit that charged `units`. `eligible` means its
   * operation left the state unchanged and the commit was accepted.
   */
  finish(g: Graph, eligible: boolean, units: number): void {
    if (!this.enabled() || !eligible || units <= 0) {
      this.reset();
      return;
    }
    this.after.capture(g);
    if (!this.before.equal(this.after)) {
      this.reset();
      return;
    }
    // Two fixed-point commits at the same state charge the same work; anything else means the
    // state was not a fixed point after all.
    if (this.streak > 0 && units !== this.units) this.streak = 0;
    this.streak++;
    this.units = units;
  }

  /** Go's `reset`. */
  reset(): void {
    this.streak = 0;
    this.units = 0;
  }
}
