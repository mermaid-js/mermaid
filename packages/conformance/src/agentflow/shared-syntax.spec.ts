import { describe, expect, it } from 'vitest';
import { parseAgentflow } from '@mermaid-js/diagram-agentflow/testing';
import { parseFlowchart } from '@mermaid-js/diagram-flowchart/testing';

/**
 * D595 (amending D467): agentflow's lexer and parser are a dialect of the flow family's, which
 * agentflow shares with flowchart through `@mermaid-js/shared/parser/flow`, and the two must not
 * drift apart where the two grammars are the same. v12's `agentflow-flowchart-parity.spec.ts` fed
 * its `SHARED_SYNTAX` bodies to both v12 parsers; this test-only spec feeds them to both v13
 * parsers (and each type to mermaid\@12), which must agree on accept/reject and, where both
 * accept, on the vertices and edges they read.
 *
 * mermaid\@12.2.0's verdict on each body is a literal (D863: a fixed list of sources not in the
 * corpus): `v12` is whether it accepted the body under `agentflow-beta TB` and under
 * `flowchart TB`, which it did alike for each.
 */
const SHARED_SYNTAX: readonly (readonly [body: string, v12: boolean])[] = [
  ['  A@{ label: "hello" }', true],
  ['  A@{ shape: rect }', true],
  ['  A@{ label: a^b }', false],
  ['  A@{\n    label: "multi"\n  }', true],
  ['  A["Label"] --> B["Other"]', true],
  ['  A -- text --> B', true],
  ['  A["a (paren) b"]', true],
];

const agentflow = (body: string) => parseAgentflow(`agentflow-beta TB\n${body}\n`);
const flowchart = (body: string) => parseFlowchart(`flowchart TB\n${body}\n`);
const accepted = (r: { diagnostics: readonly { severity: string }[] }) =>
  !r.diagnostics.some((d) => d.severity === 'error');

describe('agentflow / flowchart parser parity (D467, D595)', () => {
  it.each(SHARED_SYNTAX)('agrees on %j', (body, v12) => {
    const a = agentflow(body);
    const f = flowchart(body);
    expect(accepted(a)).toBe(accepted(f));
    expect(v12).toBe(accepted(a));
    expect(v12).toBe(accepted(f));
    if (!accepted(a)) return;
    expect(a.model.vertices.map((v) => [v.id, v.text, v.labelType])).toEqual(
      f.model.vertices.map((v) => [v.id, v.text, v.labelType])
    );
    expect(a.model.edges.map((e) => [e.id, e.start, e.end, e.text])).toEqual(
      f.model.edges.map((e) => [e.id, e.start, e.end, e.text])
    );
  });

  it('rejects a caret in shape data exactly like flowchart does', () => {
    // `<shapeData>[^}^"]+`: agentflow once used `[^}"]+`, which accepted `A@{ label: a^b }`
    // where flowchart raises a lexical error.
    expect(accepted(agentflow('  A@{ label: a^b }'))).toBe(false);
    expect(accepted(flowchart('  A@{ label: a^b }'))).toBe(false);
  });
});
