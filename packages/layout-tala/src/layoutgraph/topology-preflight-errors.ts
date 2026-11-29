// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/topology_preflight.go
// (d2 411e9ce52): the error of the topology preflight. Go makes these with `fmt.Errorf`; the
// port throws them, with Go's text.

/** A graph that the bounded topology preflight refuses. The message is Go's. */
export class TopologyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TopologyError';
  }
}
