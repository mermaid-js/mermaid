/** `labelRange` on the architecture AST (D944): `[…]` labels, not the ids statements refer to. */
import { describe, expect, it } from 'vitest';
import type { AstNode } from '@mermaid-js/core/parser-kit';
import { parseArchitecture } from '../testing.ts';

const SRC = `architecture-beta
  title Not drawn
  group api(cloud)[ API ]
  group inner["\`**md** grp\`"] in api
  group bare
  service db(database)[Database] in api
  service disk "TXT"['Single q'] in api
  service plain(server)
  junction j in api
  db:L -[ edge label ]- R:disk
  disk:T --> B:plain
`;

const labels = (src: string): [string, string | undefined][] =>
  parseArchitecture(src).ast.children.map((n: AstNode) => {
    const r = n.labelRange;
    return [n.id, r && src.slice(r.start, r.end)];
  });

describe('architecture labelRange', () => {
  it('spans each `[…]` label, and nothing for an element without one', () => {
    expect(labels(SRC)).toEqual([
      ['architecture', undefined],
      ['title', undefined],
      ['group:api', 'API'],
      ['group:inner', '**md** grp'],
      ['group:bare', undefined],
      ['service:db', 'Database'],
      ['service:disk', 'Single q'],
      ['service:plain', undefined],
      ['junction:j', undefined],
      ['edge:db->disk', 'edge label'],
      ['edge:disk->plain', undefined],
    ]);
  });
});
