// The `ShortcutEdgeRoutes` stage: Go's `(*pipeline).shortcutEdgeRoutes` in d2
// d2layouts/d2talalayout/internal/engine/pipeline.go (d2 411e9ce52). It runs
// routing.ShortcutEdgeRoutes(ctx, p.graph) (`routing/shortcut-routes.ts`, #1477).

import { routingShortcutEdgeRoutes as shortcut } from '../../routing/shortcut-routes.ts';
import type { StageRun } from '../pipeline.ts';

export const shortcutEdgeRoutes: StageRun | undefined = (pipeline) => {
  shortcut(pipeline.graph);
};
