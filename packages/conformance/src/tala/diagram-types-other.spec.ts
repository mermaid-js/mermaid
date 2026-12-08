// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * TALA conformance checks for ER, requirement, usecase, agentflow, and mindmap diagrams
 * (#1483, D789; split from `diagram-types.spec.ts`).
 */
import { registerDiagramTypeChecks } from './diagram-types-helper.ts';

for (const type of ['er-diagram', 'requirement', 'usecase', 'agentflow', 'mindmap'] as const) {
  registerDiagramTypeChecks(type);
}
