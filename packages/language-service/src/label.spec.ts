import { beforeAll, describe, expect, it } from 'vitest';
import { createLanguageService } from './index.ts';

const service = createLanguageService();
beforeAll(() => service.preload(), 60_000);

const textOf = (code: string, id: string) => {
  const doc = service.update('file:///label.mmd', code);
  const label = doc.labelOf(id);
  if (!label) return undefined;
  return {
    text: code.slice(label.textRange.start, label.textRange.end),
    raw: code.slice(label.range.start, label.range.end),
    nodeId: label.nodeId,
  };
};

describe('DocumentSnapshot.labelOf (D887)', () => {
  it('selects flowchart node, edge, subgraph, embed, empty quoted, and shape-data labels', () => {
    const flow = [
      'flowchart TD',
      '  A[Christmas] -->|Get money| B(Go shopping)',
      '  B --> C{"Let me think"}',
      '  C -- Two --> E[fa:fa-car Car]',
      '  F["`**Bold** text`"]',
      '  G@{ label: "" }',
      '  H@{ shape: rect, label: "Shape Data" }',
      '  subgraph S[My Group]',
      '    D',
      '  end',
      '  mermaid login["Login"] {',
      '    sequenceDiagram',
      '      A->>B: hi',
      '  }',
    ].join('\n');
    expect(textOf(flow, 'n:A')).toEqual({ text: 'Christmas', raw: 'Christmas', nodeId: 'n:A' });
    expect(textOf(flow, 'e:A>B')).toEqual({
      text: 'Get money',
      raw: 'Get money',
      nodeId: 'e:A>B',
    });
    expect(textOf(flow, 'n:C')).toEqual({
      text: 'Let me think',
      raw: '"Let me think"',
      nodeId: 'n:C',
    });
    expect(textOf(flow, 'e:C>E')).toEqual({ text: 'Two', raw: 'Two', nodeId: 'e:C>E' });
    expect(textOf(flow, 'n:F')).toEqual({
      text: '**Bold** text',
      raw: '"`**Bold** text`"',
      nodeId: 'n:F',
    });
    expect(textOf(flow, 'n:G')).toEqual({ text: '', raw: '""', nodeId: 'n:G' });
    expect(textOf(flow, 'n:H')).toEqual({
      text: 'Shape Data',
      raw: '"Shape Data"',
      nodeId: 'n:H',
    });
    expect(textOf(flow, 's:S')).toEqual({ text: 'My Group', raw: 'My Group', nodeId: 's:S' });
    expect(textOf(flow, 'n:login')).toEqual({
      text: 'Login',
      raw: '"Login"',
      nodeId: 'n:login',
    });
    expect(textOf(flow, 'n:D')).toBeUndefined();
    expect(textOf(flow, 'e:B>C')).toBeUndefined();
  });

  it('resolves repeated flowchart node mentions to the last winning label', () => {
    const flow = 'flowchart TD\n  A --> B\n  B[First] --> C\n  B["Second"] --> D\n  B --> E';
    expect(textOf(flow, 'n:B')).toEqual({
      text: 'Second',
      raw: '"Second"',
      nodeId: 'n:B@3',
    });
  });

  it('selects mindmap shaped, quoted, markdown, and bare node labels', () => {
    const mindmap =
      'mindmap\n  root((Holidays))\n    A[Plan trip]\n      B["`**Book**`"]\n      Book flights';
    expect(textOf(mindmap, 'n:root')).toEqual({
      text: 'Holidays',
      raw: 'Holidays',
      nodeId: 'n:root',
    });
    expect(textOf(mindmap, 'n:A')).toEqual({ text: 'Plan trip', raw: 'Plan trip', nodeId: 'n:A' });
    expect(textOf(mindmap, 'n:B')).toEqual({
      text: '**Book**',
      raw: '"`**Book**`"',
      nodeId: 'n:B',
    });
    expect(textOf(mindmap, 'n:Book flights')).toEqual({
      text: 'Book flights',
      raw: 'Book flights',
      nodeId: 'n:Book flights',
    });
  });

  it('selects kanban column, card, shape-data, and merged column labels', () => {
    const kanban = [
      'kanban',
      '  todo[To Do]',
      '    t1[Write plan]',
      '    Bare task',
      '    t2@{ label: "From data" }',
      '  todo[Backlog]',
    ].join('\n');
    expect(textOf(kanban, 'n:todo')).toEqual({
      text: 'Backlog',
      raw: 'Backlog',
      nodeId: 'n:todo@2',
    });
    expect(textOf(kanban, 'n:t1')).toEqual({
      text: 'Write plan',
      raw: 'Write plan',
      nodeId: 'n:t1',
    });
    expect(textOf(kanban, 'n:Bare task')).toEqual({
      text: 'Bare task',
      raw: 'Bare task',
      nodeId: 'n:Bare task',
    });
    expect(textOf(kanban, 'n:t2')).toEqual({
      text: 'From data',
      raw: '"From data"',
      nodeId: 'n:t2',
    });
  });

  it('selects sequence participant alias, data alias, message, note, and fragment labels', () => {
    const seq = [
      'sequenceDiagram',
      '  title Order Flow',
      '  participant A as Alice',
      '  participant B@{ alias: "Bob" }',
      '  A->>B: Hello Bob',
      '  Note right of B: Thinks',
      '  loop Every minute',
      '    B-->>A: Heartbeat',
      '  end',
      '  participant A as Alice 2',
    ].join('\n');
    expect(textOf(seq, 'st:1')).toEqual({
      text: 'Order Flow',
      raw: 'Order Flow',
      nodeId: 'st:1',
    });
    expect(textOf(seq, 'p:A')).toEqual({
      text: 'Alice 2',
      raw: 'Alice 2',
      nodeId: 'p:A@4',
    });
    expect(textOf(seq, 'p:B')).toEqual({
      text: 'Bob',
      raw: '"Bob"',
      nodeId: 'p:B',
    });
    expect(textOf(seq, 'm:A>B')).toEqual({
      text: 'Hello Bob',
      raw: 'Hello Bob',
      nodeId: 'm:A>B',
    });
    expect(textOf(seq, 'note:1')).toEqual({
      text: 'Thinks',
      raw: 'Thinks',
      nodeId: 'note:1',
    });
    expect(textOf(seq, 'f:loop#1')).toEqual({
      text: 'Every minute',
      raw: 'Every minute',
      nodeId: 'f:loop#1',
    });
  });

  it('selects class labels, namespaces, relations, notes, and repeated mentions', () => {
    const cls = [
      'classDiagram',
      '  namespace Core["Core Domain"] {',
      '    class Animal["Wild Animal"] {',
      '      +String name',
      '    }',
      '  }',
      '  Animal <|-- Dog : inherits',
      '  note for Dog "Good boy"',
    ].join('\n');
    expect(textOf(cls, 's:Core')).toEqual({
      text: 'Core Domain',
      raw: '"Core Domain"',
      nodeId: 's:Core',
    });
    expect(textOf(cls, 'n:Animal')).toEqual({
      text: 'Wild Animal',
      raw: '"Wild Animal"',
      nodeId: 'n:Animal',
    });
    expect(textOf(cls, 'n:Dog')).toBeUndefined();
    expect(textOf(cls, 'e:Animal>Dog')).toEqual({
      text: 'inherits',
      raw: 'inherits',
      nodeId: 'e:Animal>Dog',
    });
    expect(textOf(cls, 'note:1')).toEqual({
      text: 'Good boy',
      raw: '"Good boy"',
      nodeId: 'note:1',
    });
  });

  it('selects state descriptions, transitions, notes, and composites', () => {
    const st = [
      'stateDiagram-v2',
      '  state "Idle State" as Idle',
      '  Idle --> Active : start',
      '  note right of Idle : Waiting',
      '  state "Running Phase" as Run {',
      '    Sub1',
      '  }',
    ].join('\n');
    expect(textOf(st, 'n:Idle')).toEqual({
      text: 'Idle State',
      raw: '"Idle State"',
      nodeId: 'n:Idle',
    });
    expect(textOf(st, 'e:Idle>Active')).toEqual({
      text: 'start',
      raw: 'start',
      nodeId: 'e:Idle>Active',
    });
    expect(textOf(st, 'note:1')).toEqual({
      text: 'Waiting',
      raw: 'Waiting',
      nodeId: 'note:1',
    });
    expect(textOf(st, 's:Run')).toEqual({
      text: 'Running Phase',
      raw: '"Running Phase"',
      nodeId: 's:Run',
    });
  });

  it('selects ER entity aliases, relationship roles, and subgraph titles', () => {
    const er = [
      'erDiagram',
      '  CUSTOMER["Customer Account"]',
      '  CUSTOMER ||--o{ ORDER : "places order"',
      '  subgraph Billing["Billing System"]',
      '    INVOICE',
      '  end',
    ].join('\n');
    expect(textOf(er, 'n:CUSTOMER')).toEqual({
      text: 'Customer Account',
      raw: '"Customer Account"',
      nodeId: 'n:CUSTOMER',
    });
    expect(textOf(er, 'e:CUSTOMER>ORDER')).toEqual({
      text: 'places order',
      raw: '"places order"',
      nodeId: 'e:CUSTOMER>ORDER',
    });
    expect(textOf(er, 's:Billing')).toEqual({
      text: 'Billing System',
      raw: '"Billing System"',
      nodeId: 's:Billing',
    });
  });

  it('selects usecase elements, relations, boundaries, notes, and forward mentions', () => {
    const uc = [
      'usecase-beta',
      '  actor U("End User")',
      '  U -- uses --> Login',
      '  Login("Sign In")',
      '  systemBoundary Auth["Auth System"]',
      '    Logout("Sign Out")',
      '  end',
      '  note for U "Primary actor"',
    ].join('\n');
    expect(textOf(uc, 'actor:U')).toEqual({
      text: 'End User',
      raw: '"End User"',
      nodeId: 'actor:U',
    });
    expect(textOf(uc, 'usecase:Login')).toEqual({
      text: 'Sign In',
      raw: '"Sign In"',
      nodeId: 'usecase:Login@2',
    });
    expect(textOf(uc, 'rel:U->Login')).toEqual({
      text: 'uses',
      raw: 'uses',
      nodeId: 'rel:U->Login',
    });
    expect(textOf(uc, 'boundary:Auth')).toEqual({
      text: 'Auth System',
      raw: '"Auth System"',
      nodeId: 'boundary:Auth',
    });
    expect(textOf(uc, 'note:1')).toEqual({
      text: 'Primary actor',
      raw: '"Primary actor"',
      nodeId: 'note:1',
    });
  });

  it('selects block node, composite, edge, markdown, and merged labels', () => {
    const blk = [
      'block-beta',
      '  a["Alpha"] -- "calls" --> b["`**Beta**`"]',
      '  a["Alpha Updated"]',
      '  block:grp["Group Box"]',
      '    c["Child"]',
      '  end',
    ].join('\n');
    expect(textOf(blk, 'block:a')).toEqual({
      text: 'Alpha Updated',
      raw: '"Alpha Updated"',
      nodeId: 'block:a@2',
    });
    expect(textOf(blk, 'block:b')).toEqual({
      text: '**Beta**',
      raw: '"`**Beta**`"',
      nodeId: 'block:b',
    });
    expect(textOf(blk, 'edge:a->b')).toEqual({
      text: 'calls',
      raw: '"calls"',
      nodeId: 'edge:a->b',
    });
    expect(textOf(blk, 'block:grp')).toEqual({
      text: 'Group Box',
      raw: '"Group Box"',
      nodeId: 'block:grp',
    });
  });

  it('selects C4 and c4-beta element, boundary, and relation labels', () => {
    const c4 = [
      'C4Context',
      '  Person(u, "User", "Uses system")',
      '  System_Boundary(b, "Core") {',
      '    System(s, $label="API")',
      '  }',
      '  Rel(u, s, "Calls")',
    ].join('\n');
    expect(textOf(c4, 'element:u')).toEqual({ text: 'User', raw: '"User"', nodeId: 'element:u' });
    expect(textOf(c4, 'boundary:b')).toEqual({
      text: 'Core',
      raw: '"Core"',
      nodeId: 'boundary:b',
    });
    expect(textOf(c4, 'element:s')).toEqual({ text: 'API', raw: '"API"', nodeId: 'element:s' });
    expect(textOf(c4, 'rel:u->s')).toEqual({
      text: 'Calls',
      raw: '"Calls"',
      nodeId: 'rel:u->s',
    });

    const c4b = [
      'c4-beta context',
      '  title Payment Context',
      '  person u "Customer"',
      '  softwareSystem s "Payments"',
      '  u --> s : "Pays with"',
    ].join('\n');
    expect(textOf(c4b, 'title')).toEqual({
      text: 'Payment Context',
      raw: 'Payment Context',
      nodeId: 'title',
    });
    expect(textOf(c4b, 'element:u')).toEqual({
      text: 'Customer',
      raw: '"Customer"',
      nodeId: 'element:u',
    });
    expect(textOf(c4b, 'rel:u->s')).toEqual({
      text: 'Pays with',
      raw: '"Pays with"',
      nodeId: 'rel:u->s',
    });
  });

  it('selects architecture group, service, edge, and title labels', () => {
    const arch = [
      'architecture-beta',
      '  title Cloud Infra',
      '  group api(cloud)["API Tier"]',
      '  service db(database)[Database] in api',
      '  service web(server)[Web] in api',
      '  web:R -[HTTPS]- L:db',
    ].join('\n');
    expect(textOf(arch, 'title')).toEqual({
      text: 'Cloud Infra',
      raw: 'Cloud Infra',
      nodeId: 'title',
    });
    expect(textOf(arch, 'group:api')).toEqual({
      text: 'API Tier',
      raw: '"API Tier"',
      nodeId: 'group:api',
    });
    expect(textOf(arch, 'service:db')).toEqual({
      text: 'Database',
      raw: 'Database',
      nodeId: 'service:db',
    });
    expect(textOf(arch, 'edge:web->db')).toEqual({
      text: 'HTTPS',
      raw: 'HTTPS',
      nodeId: 'edge:web->db',
    });
  });

  it('selects requirement text field labels', () => {
    const req = [
      'requirementDiagram',
      '  requirement auth_req {',
      '    id: 1',
      '    text: "Users must authenticate"',
      '    risk: high',
      '    verifymethod: test',
      '  }',
    ].join('\n');
    expect(textOf(req, 'requirement:auth_req')).toEqual({
      text: 'Users must authenticate',
      raw: '"Users must authenticate"',
      nodeId: 'requirement:auth_req',
    });
  });
});
