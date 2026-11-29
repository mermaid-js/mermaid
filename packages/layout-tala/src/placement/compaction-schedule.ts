// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/compaction_schedule.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/compaction_schedule.go (d2
// 411e9ce52): the compactions of one level, skipping those known to change nothing.
// cspell:ignore sizeless

import type { Graph } from '../layoutgraph/graph.ts';
import type { RunContext, ScoreMemoStats } from '../layoutgraph/run-context.ts';
import type { LayoutAxis } from './axis.ts';
import { compaction } from './compaction.ts';
import type { CompactionOptions } from './compaction.ts';
import { quietMismatch } from './optimizer-quiet.ts';
import { OptimizerStateImage } from './optimizer-score-memo.ts';

/**
 * Go's `compactionScheduleEntries`: the option sets that recur within a level (the sizeless
 * phase's two axes, the sized phase's two axes once its factor is 1).
 */
const COMPACTION_SCHEDULE_ENTRIES = 4;

/** Go's `compactionScheduleKey`. The factor compares by its bits (`Object.is`). */
interface CompactionScheduleKey {
  axis: LayoutAxis;
  factor: number;
  includeSizes: boolean;
  transition: boolean;
  abductions: boolean;
  moveWorkLimit: number;
}

interface CompactionScheduleEntry {
  key: CompactionScheduleKey | undefined;
  image: OptimizerStateImage;
  valid: boolean;
}

function sameKey(a: CompactionScheduleKey | undefined, b: CompactionScheduleKey): boolean {
  return (
    a !== undefined &&
    a.axis === b.axis &&
    Object.is(a.factor, b.factor) &&
    a.includeSizes === b.includeSizes &&
    a.transition === b.transition &&
    a.abductions === b.abductions &&
    a.moveWorkLimit === b.moveWorkLimit
  );
}

/**
 * Go's `compactionSchedule`: runs the compactions of one `placeNodesOrthogonally` call and
 * skips one when the last compaction with the same options left the level as it found it and
 * the level is still in that state (`OptimizerStateImage` records it bit for bit). A skip
 * changes only the work charged, as in Go, so it is kept.
 *
 * Go's package variable `skipKnownNoOpCompactions` (tests flip it) is `ctx.skipKnownNoOpCompactions`
 * here; unset is Go's default, `true`.
 */
export class CompactionSchedule {
  private readonly entries: CompactionScheduleEntry[] = [];
  private next = 0;
  /** The state before the compaction that is running. */
  private before = new OptimizerStateImage();
  /** Counts the skips, and with `verify` runs and checks them (tests only). */
  stats: ScoreMemoStats | undefined;

  constructor(stats: ScoreMemoStats | undefined) {
    this.stats = stats;
    for (let i = 0; i < COMPACTION_SCHEDULE_ENTRIES; i++) {
      this.entries.push({ key: undefined, image: new OptimizerStateImage(), valid: false });
    }
  }

  /**
   * Go's `run`: `compaction(ctx, graph, options)` for the level `graph`. `edgeAbductions` must
   * be unset or the same list in every call of one schedule.
   */
  run(ctx: RunContext, graph: Graph, options: CompactionOptions): void {
    if (ctx.skipKnownNoOpCompactions === false) {
      compaction(ctx, graph, options);
      return;
    }
    const key: CompactionScheduleKey = {
      axis: options.axis,
      factor: options.factor,
      includeSizes: options.includeSizes === true,
      transition: options.transition === true,
      abductions: options.edgeAbductions !== undefined,
      moveWorkLimit: options.moveWorkLimit ?? 0,
    };
    for (const entry of this.entries) {
      if (entry.valid && sameKey(entry.key, key) && entry.image.unchanged(graph)) {
        this.verifySkip(ctx, graph, options, entry);
        return;
      }
    }
    this.before.captureGraph(graph, 1, 0);
    compaction(ctx, graph, options);
    if (this.before.version === 0 || !this.before.unchanged(graph)) return;
    // Record the state: reuse the entry of the same options, else the next.
    let slot = this.entries.findIndex((entry) => entry.valid && sameKey(entry.key, key));
    if (slot < 0) {
      slot = this.next;
      this.next = (this.next + 1) % this.entries.length;
    }
    const entry = this.entries[slot] as CompactionScheduleEntry;
    entry.key = key;
    entry.valid = true;
    const image = entry.image;
    entry.image = this.before;
    this.before = image;
  }

  /** The stats of a skip; with `verify`, the skipped compaction runs and must change nothing. */
  private verifySkip(
    ctx: RunContext,
    graph: Graph,
    options: CompactionOptions,
    entry: CompactionScheduleEntry
  ): void {
    const stats = this.stats;
    if (stats === undefined) return;
    stats.compactionSkips++;
    if (!stats.verify) return;
    compaction(ctx, graph, options);
    if (!entry.image.unchanged(graph)) {
      quietMismatch(
        stats,
        `a skipped ${options.axis} compaction (factor ${options.factor}) changes the level`
      );
    }
  }

  /** Go's `release`: drops the node references. */
  release(): void {
    for (const entry of this.entries) {
      entry.image.release();
      entry.valid = false;
    }
    this.before.release();
  }
}
