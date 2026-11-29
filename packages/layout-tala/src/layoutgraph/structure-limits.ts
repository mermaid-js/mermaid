// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/structure_api.go and
// topology_preflight.go (d2 411e9ce52): `MaxTopologyReferences` (Go's
// `maxEngineTopologyReferences`). `MinArrowheadClearance` is in `geometry-policy.ts`.

/** Go's `layoutgraph.MaxTopologyReferences`: the most topology references one graph holds. */
export const MAX_TOPOLOGY_REFERENCES = 1_000_000;
