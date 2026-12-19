// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52):
// `defaultPipelineStages`, the order every layout runs its stages in.
//
// Each stage's function is in its own file in stages/. A stage ticket changes that file only,
// so two tickets never edit the same list.

import type { PipelineStage } from './pipeline.ts';
import { alignAxes } from './stages/align-axes.ts';
import { balanceEdgeSegments } from './stages/balance-edge-segments.ts';
import { balanceSymmetry } from './stages/balance-symmetry.ts';
import { binPack } from './stages/bin-pack.ts';
import { cleanupStuff } from './stages/cleanup-stuff.ts';
import { crosshatch } from './stages/crosshatch.ts';
import { dejitter } from './stages/dejitter.ts';
import { edgeRouting } from './stages/edge-routing.ts';
import { equidistance } from './stages/equidistance.ts';
import { fixClusterEdgeBranching } from './stages/fix-cluster-edge-branching.ts';
import { gapNormalization } from './stages/gap-normalization.ts';
import { nodePlacement } from './stages/node-placement.ts';
import { normalize } from './stages/normalize.ts';
import { nudgeEdgeChannels } from './stages/nudge-edge-channels.ts';
import { optimizeClusters } from './stages/optimize-clusters.ts';
import { placeLabels } from './stages/place-labels.ts';
import { preprocess } from './stages/preprocess.ts';
import { preprocessClusters } from './stages/preprocess-clusters.ts';
import { preprocessHierarchies } from './stages/preprocess-hierarchies.ts';
import { preprocessHubs } from './stages/preprocess-hubs.ts';
import { preprocessSequences } from './stages/preprocess-sequences.ts';
import { preprocessTrees } from './stages/preprocess-trees.ts';
import { prescale } from './stages/prescale.ts';
import { reorderDuplicates } from './stages/reorder-duplicates.ts';
import { rescale } from './stages/rescale.ts';
import { shortcutEdgeRoutes } from './stages/shortcut-edge-routes.ts';
import { simplifyEdgeRoutes } from './stages/simplify-edge-routes.ts';
import { straightEdgesFallback } from './stages/straight-edges-fallback.ts';
import { swapEdgePorts } from './stages/swap-edge-ports.ts';
import { swapStuff } from './stages/swap-stuff.ts';
import { traceEdgesToShapeBorder } from './stages/trace-edges-to-shape-border.ts';
import { transpose } from './stages/transpose.ts';

/** Go's `defaultPipelineStages`. `AlignAxes`, `BinPack` and `EdgeRouting` run more than once. */
export const DEFAULT_PIPELINE_STAGES: readonly PipelineStage[] = [
  { name: 'Prescale', run: prescale },
  { name: 'PreprocessSequences', run: preprocessSequences },
  { name: 'Preprocess', run: preprocess },
  { name: 'PreprocessTrees', run: preprocessTrees },
  { name: 'PreprocessHierarchies', run: preprocessHierarchies },
  { name: 'PreprocessClusters', run: preprocessClusters },
  { name: 'PreprocessHubs', run: preprocessHubs },
  { name: 'NodePlacement', run: nodePlacement },
  { name: 'SwapStuff', run: swapStuff },
  { name: 'Transpose', run: transpose },
  { name: 'AlignAxes', run: alignAxes },
  { name: 'GapNormalization', run: gapNormalization },
  { name: 'AlignAxes', run: alignAxes },
  { name: 'OptimizeClusters', run: optimizeClusters },
  { name: 'AlignAxes', run: alignAxes },
  { name: 'BalanceSymmetry', run: balanceSymmetry },
  { name: 'Equidistance', run: equidistance },
  { name: 'AlignAxes', run: alignAxes },
  { name: 'BinPack', run: binPack },
  { name: 'CleanupStuff', run: cleanupStuff },
  { name: 'Rescale', run: rescale },
  { name: 'EdgeRouting', run: edgeRouting },
  { name: 'Crosshatch', run: crosshatch },
  { name: 'Dejitter', run: dejitter },
  { name: 'EdgeRouting', run: edgeRouting },
  { name: 'SimplifyEdgeRoutes', run: simplifyEdgeRoutes },
  { name: 'SwapEdgePorts', run: swapEdgePorts },
  { name: 'StraightEdgesFallback', run: straightEdgesFallback },
  { name: 'BalanceEdgeSegments', run: balanceEdgeSegments },
  { name: 'FixClusterEdgeBranching', run: fixClusterEdgeBranching },
  { name: 'TraceEdgesToShapeBorder', run: traceEdgesToShapeBorder },
  { name: 'ReorderDuplicates', run: reorderDuplicates },
  { name: 'BinPack', run: binPack },
  { name: 'PlaceLabels', run: placeLabels },
  { name: 'NudgeEdgeChannels', run: nudgeEdgeChannels },
  { name: 'ShortcutEdgeRoutes', run: shortcutEdgeRoutes },
  { name: 'Normalize', run: normalize },
];
