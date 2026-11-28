// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/structure_api.go,
// topology_preflight.go and geometry_policy.go (d2 411e9ce52): `MaxTopologyReferences` (Go's
// `maxEngineTopologyReferences`) and `MinArrowheadClearance`.

/** Go's `layoutgraph.MaxTopologyReferences`: the most topology references one graph holds. */
export const MAX_TOPOLOGY_REFERENCES = 1_000_000;

/** Go's `layoutgraph.MinArrowheadClearance`: the shortest route length an arrowhead fits on. */
export const MIN_ARROWHEAD_CLEARANCE = 20.0;
