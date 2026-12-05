// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// The `ShortcutEdgeRoutes` stage: Go's `(*pipeline).shortcutEdgeRoutes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.ShortcutEdgeRoutes(ctx, p.graph) (`routing/shortcut-routes.ts`, #1477).

import { routingShortcutEdgeRoutes as shortcut } from '../../routing/shortcut-routes.ts';
import type { StageRun } from '../pipeline.ts';

export const shortcutEdgeRoutes: StageRun = (pipeline) => {
  shortcut(pipeline.graph);
};
