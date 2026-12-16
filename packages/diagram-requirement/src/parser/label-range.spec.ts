// cspell:words docref
/**
 * Label ranges (D944): the span of the text each element draws as its label, as the user would
 * retype it. Requirement and element names are referred to by relations, so they are no label: a
 * requirement's label is its `text:`, a relation's its kind.
 */
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { describe, expect, it } from 'vitest';
import { parseRequirement } from './index.ts';

const src = [
  'requirementDiagram',
  '  requirement plain {',
  '    id: 1',
  '    text: the test text. ',
  '  }',
  '  functionalRequirement "quoted req" {',
  '    text: "`**md** text`"',
  '    text: second',
  '  }',
  '  designConstraint multi {',
  '    text: "two',
  '    lines"',
  '  }',
  '  requirement bare {',
  '    risk: high',
  '  }',
  '  element sim {',
  '    type: simulation',
  '    docRef: reqs/sim',
  '  }',
  '  sim - satisfies -> plain',
  '  plain <- contains - "quoted req"',
].join('\n');

const { ast, diagnostics } = parseRequirement(src);
const labels = new Map<string, string | undefined>();
const walk = (n: AstNode) => {
  labels.set(n.id, n.labelRange && src.slice(n.labelRange.start, n.labelRange.end));
  for (const c of n.children ?? []) walk(c);
};
ast.children.forEach(walk);

describe('requirement label ranges (D944)', () => {
  it('parses cleanly', () => expect(diagnostics).toEqual([]));

  it.each([
    ['requirement:plain', 'the test text.'],
    ['requirement:quoted req', '**md** text'],
    ['requirement:multi', 'two\n    lines'],
    ['relation:sim->plain', 'satisfies'],
    ['relation:quoted req->plain', 'contains'],
  ])('%s draws %j', (id, label) => expect(labels.get(id)).toBe(label));

  it.each([
    ['requirement:bare', 'no text: its name is referred to'],
    ['element:sim', 'an element has no text: its name is referred to'],
  ])('%s has none (%s)', (id) => {
    expect(labels.has(id)).toBe(true);
    expect(labels.get(id)).toBeUndefined();
  });
});
