// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA conformance checks for `state-diagram-v2` `pr-check` fixtures (#1483, D789; split from
 * `diagram-types.spec.ts`).
 */
import { registerDiagramTypeChecks } from './diagram-types-helper.ts';
import { fixturesOf } from './harness/mermaid-graphs.ts';

registerDiagramTypeChecks('state-diagram-v2', {
  fixtures: fixturesOf('state-diagram-v2', ['pr-check']),
  label: 'state-diagram-v2 (pr-check) with layout: tala',
  checkFixtureCount: true,
});
