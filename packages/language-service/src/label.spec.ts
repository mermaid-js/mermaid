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

  it('selects pie, packet, and cynefin labels with quotes in range and inner text in textRange', () => {
    const pie = 'pie\n  title Pets\n  "Dogs" : 42\n  "`**Cats**`" : 10';
    expect(textOf(pie, 'title')).toEqual({ text: 'Pets', raw: 'Pets', nodeId: 'title' });
    expect(textOf(pie, 'slice:Dogs')).toEqual({
      text: 'Dogs',
      raw: '"Dogs"',
      nodeId: 'slice:Dogs',
    });
    expect(textOf(pie, 'slice:`**Cats**`')).toEqual({
      text: '**Cats**',
      raw: '"`**Cats**`"',
      nodeId: 'slice:`**Cats**`',
    });

    const packet = 'packet-beta\n  title Header\n  0-15: "Source Port"';
    expect(textOf(packet, 'title')).toEqual({ text: 'Header', raw: 'Header', nodeId: 'title' });
    expect(textOf(packet, 'field:0-15')).toEqual({
      text: 'Source Port',
      raw: '"Source Port"',
      nodeId: 'field:0-15',
    });

    const cyn =
      'cynefin-beta\n  title Sense\n  complex\n    "Probe"\n  complex --> clear : "Simplify"';
    expect(textOf(cyn, 'title')).toEqual({ text: 'Sense', raw: 'Sense', nodeId: 'title' });
    expect(textOf(cyn, 'i:complex/Probe')).toEqual({
      text: 'Probe',
      raw: '"Probe"',
      nodeId: 'i:complex/Probe',
    });
    expect(textOf(cyn, 't:complex>clear')).toEqual({
      text: 'Simplify',
      raw: '"Simplify"',
      nodeId: 't:complex>clear',
    });
  });

  it('selects gantt, timeline, journey, and ishikawa literal text labels', () => {
    const gantt = 'gantt\n  title Roadmap\n  section Phase 1\n  Design :a1, 2024-01-01, 3d';
    expect(textOf(gantt, 'st:2')).toEqual({ text: 'Roadmap', raw: 'Roadmap', nodeId: 'st:2' });
    expect(textOf(gantt, 's:Phase 1')).toEqual({
      text: 'Phase 1',
      raw: 'Phase 1',
      nodeId: 's:Phase 1',
    });
    expect(textOf(gantt, 't:a1')).toEqual({ text: 'Design', raw: 'Design', nodeId: 't:a1' });

    const tl = 'timeline\n  title History\n  section Web\n  2004 : Launch';
    expect(textOf(tl, 'st:2')).toEqual({ text: 'History', raw: 'History', nodeId: 'st:2' });
    expect(textOf(tl, 'sec:1')).toEqual({ text: 'Web', raw: 'Web', nodeId: 'sec:1' });
    expect(textOf(tl, 'per:1')).toEqual({ text: '2004', raw: '2004', nodeId: 'per:1' });
    expect(textOf(tl, 'ev:1.1')).toEqual({ text: 'Launch', raw: 'Launch', nodeId: 'ev:1.1' });

    const journey = 'journey\n  title My Day\n  section Morning\n  Make tea: 5: Me';
    expect(textOf(journey, 'st:2')).toEqual({ text: 'My Day', raw: 'My Day', nodeId: 'st:2' });
    expect(textOf(journey, 's:Morning')).toEqual({
      text: 'Morning',
      raw: 'Morning',
      nodeId: 's:Morning',
    });
    expect(textOf(journey, 't:1')).toEqual({
      text: 'Make tea',
      raw: 'Make tea',
      nodeId: 't:1',
    });

    const ish = 'ishikawa-beta\n  Defect\n    Process\n      Training';
    expect(textOf(ish, 'effect')).toEqual({ text: 'Defect', raw: 'Defect', nodeId: 'effect' });
    expect(textOf(ish, 'cause:1')).toEqual({ text: 'Process', raw: 'Process', nodeId: 'cause:1' });
    expect(textOf(ish, 'cause:1.1')).toEqual({
      text: 'Training',
      raw: 'Training',
      nodeId: 'cause:1.1',
    });
  });

  it('selects quadrant, xychart, radar, treemap, and treeView labels', () => {
    const quad = [
      'quadrantChart',
      '  title Reach vs Engagement',
      '  x-axis Low --> High',
      '  quadrant-1 Expand',
      '  "Campaign A": [0.3, 0.6]',
    ].join('\n');
    expect(textOf(quad, 'st:2')).toEqual({
      text: 'Reach vs Engagement',
      raw: 'Reach vs Engagement',
      nodeId: 'st:2',
    });
    expect(textOf(quad, 'ax:x')).toEqual({ text: 'Low', raw: 'Low', nodeId: 'ax:x' });
    expect(textOf(quad, 'ax:x/end')).toEqual({ text: 'High', raw: 'High', nodeId: 'ax:x/end' });
    expect(textOf(quad, 'q:1')).toEqual({ text: 'Expand', raw: 'Expand', nodeId: 'q:1' });
    expect(textOf(quad, 'pt:Campaign A')).toEqual({
      text: 'Campaign A',
      raw: '"Campaign A"',
      nodeId: 'pt:Campaign A',
    });

    const xy = [
      'xychart-beta',
      '  title "Sales 2025"',
      '  x-axis "Quarter" [Q1, Q2]',
      '  bar "Revenue" [10, 20]',
    ].join('\n');
    expect(textOf(xy, 'title')).toEqual({
      text: 'Sales 2025',
      raw: '"Sales 2025"',
      nodeId: 'title',
    });
    expect(textOf(xy, 'x-axis')).toEqual({
      text: 'Quarter',
      raw: '"Quarter"',
      nodeId: 'x-axis',
    });
    expect(textOf(xy, 'plot:1')).toEqual({
      text: 'Revenue',
      raw: '"Revenue"',
      nodeId: 'plot:1',
    });

    const radar = [
      'radar-beta',
      '  title Skills',
      '  axis a["Architecture"], b["Backend"]',
      '  curve c["Team A"]{5, 4}',
    ].join('\n');
    expect(textOf(radar, 'title')).toEqual({ text: 'Skills', raw: 'Skills', nodeId: 'title' });
    expect(textOf(radar, 'axis:a')).toEqual({
      text: 'Architecture',
      raw: '"Architecture"',
      nodeId: 'axis:a',
    });
    expect(textOf(radar, 'curve:c')).toEqual({
      text: 'Team A',
      raw: '"Team A"',
      nodeId: 'curve:c',
    });

    const tm = 'treemap-beta\n"Root"\n  "Leaf": 10';
    expect(textOf(tm, 'node:Root')).toEqual({ text: 'Root', raw: '"Root"', nodeId: 'node:Root' });
    expect(textOf(tm, 'node:Root/Leaf')).toEqual({
      text: 'Leaf',
      raw: '"Leaf"',
      nodeId: 'node:Root/Leaf',
    });

    const tv = 'treeView-beta\n  title Repo\n  "my app/"\n    index.ts';
    expect(textOf(tv, 'title')).toEqual({ text: 'Repo', raw: 'Repo', nodeId: 'title' });
    expect(textOf(tv, 'node:my app')).toEqual({
      text: 'my app/',
      raw: '"my app/"',
      nodeId: 'node:my app',
    });
    expect(textOf(tv, 'node:my app/index.ts')).toEqual({
      text: 'index.ts',
      raw: 'index.ts',
      nodeId: 'node:my app/index.ts',
    });
  });

  it('selects venn, wardley, eventmodeling, gitGraph, railroad, json, yaml, and info labels', () => {
    const venn = [
      'venn-beta',
      '  title "Overlap"',
      '  set A["Alpha"]: 10',
      '  set B: 10',
      '  union A,B["Both"]: 3',
    ].join('\n');
    expect(textOf(venn, 'title')).toEqual({
      text: 'Overlap',
      raw: '"Overlap"',
      nodeId: 'title',
    });
    expect(textOf(venn, 'set:A')).toEqual({
      text: 'Alpha',
      raw: '"Alpha"',
      nodeId: 'set:A',
    });
    expect(textOf(venn, 'union:A+B')).toEqual({
      text: 'Both',
      raw: '"Both"',
      nodeId: 'union:A+B',
    });

    const wardley = [
      'wardley-beta',
      '  title Tea Shop',
      '  component Cup [0.8, 0.5]',
      '  component Tea [0.6, 0.7]',
      '  Cup -> Tea ; needs',
      '  note "Fresh" [0.5, 0.5]',
      '  annotation 1, [0.4, 0.4] "Hot"',
    ].join('\n');
    expect(textOf(wardley, 'title')).toEqual({
      text: 'Tea Shop',
      raw: 'Tea Shop',
      nodeId: 'title',
    });
    expect(textOf(wardley, 'link:Cup->Tea')).toEqual({
      text: 'needs',
      raw: 'needs',
      nodeId: 'link:Cup->Tea',
    });
    expect(textOf(wardley, 'note:1')).toEqual({
      text: 'Fresh',
      raw: '"Fresh"',
      nodeId: 'note:1',
    });
    expect(textOf(wardley, 'annotation:1')).toEqual({
      text: 'Hot',
      raw: '"Hot"',
      nodeId: 'annotation:1',
    });

    const em = 'eventmodeling\n  tf 01 evt OrderPlaced\n  note 01 {\n    Important note\n}';
    expect(textOf(em, 'frame:01')).toEqual({
      text: 'OrderPlaced',
      raw: 'OrderPlaced',
      nodeId: 'frame:01',
    });
    expect(textOf(em, 'note:01')).toEqual({
      text: 'Important note',
      raw: 'Important note',
      nodeId: 'note:01',
    });

    const git = 'gitGraph\n  title Releases\n  commit id: "c1" tag: "v1.0"';
    expect(textOf(git, 'st:2')).toEqual({ text: 'Releases', raw: 'Releases', nodeId: 'st:2' });
    expect(textOf(git, 'c:c1')).toEqual({ text: 'v1.0', raw: '"v1.0"', nodeId: 'c:c1' });

    const rr = 'railroad-ebnf-beta\n  title Grammar\n  expr = "hello" ;';
    expect(textOf(rr, 'title')).toEqual({ text: 'Grammar', raw: 'Grammar', nodeId: 'title' });
    expect(textOf(rr, 'rule:expr/0')).toEqual({
      text: 'hello',
      raw: '"hello"',
      nodeId: 'rule:expr/0',
    });

    const js = 'json\n{\n  "name": "Alice"\n}';
    expect(textOf(js, 'name')).toEqual({ text: 'Alice', raw: '"Alice"', nodeId: 'name' });
    expect(textOf(js, 'key:name')).toEqual({
      text: 'name',
      raw: '"name"',
      nodeId: 'key:name',
    });

    const yml = 'yaml\nname: "Bob"';
    expect(textOf(yml, 'name')).toEqual({ text: 'Bob', raw: '"Bob"', nodeId: 'name' });

    const info = 'info\n  title About';
    expect(textOf(info, 'title')).toEqual({ text: 'About', raw: 'About', nodeId: 'title' });
  });
});
