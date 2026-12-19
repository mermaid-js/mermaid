// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// TALA's graph JSON for the conformance specs: read a golden, write a graph.

import type { Graph } from '@mermaid-js/layout-tala/layoutgraph';
import { deserialize } from './deserialize.ts';
import { parseLossless, stringifyLossless } from './json.ts';
import type { SerializedGraph } from './representation.ts';
import { serialize } from './serialize.ts';

export { deserialize } from './deserialize.ts';
export { parseLossless, stringifyLossless } from './json.ts';
export type { SerializedGraph } from './representation.ts';
export { serialize } from './serialize.ts';

/** Go's `graphjson.Unmarshal`: the graph in `text`. */
export function unmarshal(text: string): Graph {
  return deserialize(parseLossless(text) as SerializedGraph);
}

/** Go's `graphjson.Marshal`: `graph` as graph JSON text, which TALA and the oracle read. */
export function marshal(graph: Graph, indent?: number): string {
  return stringifyLossless(serialize(graph), indent);
}
