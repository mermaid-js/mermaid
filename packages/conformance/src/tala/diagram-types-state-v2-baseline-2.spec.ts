// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA conformance checks for `state-diagram-v2` `baseline` fixtures (slice 2 of 2; #1483, D789;
 * split from `diagram-types.spec.ts`).
 */
import { registerDiagramTypeChecks } from './diagram-types-helper.ts';
import { fixturesOf } from './harness/mermaid-graphs.ts';

registerDiagramTypeChecks('state-diagram-v2', {
  fixtures: fixturesOf('state-diagram-v2', ['baseline']).filter((_, i) => i % 2 === 1),
  label: 'state-diagram-v2 (baseline 2/2) with layout: tala',
  checkFixtureCount: false,
});
