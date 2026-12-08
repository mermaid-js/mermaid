// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA conformance checks for `state-diagram-v2` `baseline` fixtures (slice 1 of 2; #1483, D789;
 * split from `diagram-types.spec.ts`).
 */
import { registerDiagramTypeChecks } from './diagram-types-helper.ts';
import { fixturesOf } from './harness/mermaid-graphs.ts';

registerDiagramTypeChecks('state-diagram-v2', {
  fixtures: fixturesOf('state-diagram-v2', ['baseline']).filter((_, i) => i % 2 === 0),
  label: 'state-diagram-v2 (baseline 1/2) with layout: tala',
  checkFixtureCount: false,
});
