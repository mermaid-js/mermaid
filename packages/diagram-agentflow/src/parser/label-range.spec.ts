/** `labelRange` on the agentflow AST (D944): titles and labels, not the ids statements refer to. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseAgentflow } from './parser.ts';

const SRC = `agentflow-beta TB
  connector api["API"]
  connector bare
  connector md["\`**md**\`"]@{ icon: x }
  flow F1[" Flow One "]@{ label: "not drawn" }
    A1["node"] -->|"edge"| B1[unquoted node]
    B1 -- inline edge --> C1
    C1@{ label: "shape data" }
    D1@{ shape: rect, label: 'single q' }
    E1@{
      label: block yaml
    }
  end
  flow F2
    X --> api
  end
  flow
    Y
  end
  global
    Z["glob"]
  end
`;

const labels = (src: string): [string, string][] => {
  const out: [string, string][] = [];
  const walk = (n: AstNode) => {
    const r = n.labelRange;
    if (r) out.push([n.id, src.slice(r.start, r.end)]);
    n.children?.forEach(walk);
  };
  parseAgentflow(src).ast.children.forEach(walk);
  return out;
};

describe('agentflow labelRange', () => {
  it('spans each drawn label, and nothing for an id, `flow id` or a flow without one', () => {
    expect(labels(SRC)).toEqual([
      ['n:api', 'API'],
      ['n:md', '**md**'],
      ['s:F1', 'Flow One'],
      ['n:A1', 'node'],
      ['n:B1', 'unquoted node'],
      ['e:A1>B1', 'edge'],
      ['e:B1>C1', 'inline edge'],
      ['n:C1@2', 'shape data'],
      ['n:D1', 'single q'],
      ['n:E1', 'block yaml'],
      ['n:Z', 'glob'],
    ]);
  });
});
