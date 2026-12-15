// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/structure_api.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/structure_api.go and
// topology_preflight.go (d2 411e9ce52): `MaxTopologyReferences` (Go's
// `maxEngineTopologyReferences`). `MinArrowheadClearance` is in `geometry-policy.ts`.

/** Go's `layoutgraph.MaxTopologyReferences`: the most topology references one graph holds. */
export const MAX_TOPOLOGY_REFERENCES = 1_000_000;
