import { describe, expect, it } from 'vitest';
import { zenumlLabels } from '../labels.ts';
import { IMPLICIT_STARTER } from '../model.ts';
import { parseZenuml, T } from './index.ts';

describe('parseZenuml — canonical ZenUML constructs', () => {
  it('parses the existing e2e fixture basic-zen-uml-diagram.mmd', () => {
    const src = [
      '---',
      'description: >-',
      '  Basic ZenUML sequence diagram.',
      '---',
      'zenuml',
      '  A.method() {',
      '  if(x) {',
      '    B.method() {',
      '      selfCall() { return X }',
      '    }',
      '  }',
      '  }',
    ].join('\n');
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.hasImplicitStarter).toBe(true);
    expect(res.model.starter).toBeUndefined();
    expect(res.model.participants.map((p) => p.id)).toEqual(['A', 'B']);
    expect(res.symbols.every((s) => s.name !== IMPLICIT_STARTER)).toBe(true);
    expect(res.model.statements).toHaveLength(1);

    const aCall = res.model.statements[0]!;
    expect(aCall).toMatchObject({
      kind: 'sync',
      from: IMPLICIT_STARTER,
      to: 'A',
      method: 'method',
      args: '',
    });
    if (aCall.kind !== 'sync') throw new Error('expected sync');
    const ifFrag = aCall.statements[0]!;
    expect(ifFrag).toMatchObject({ kind: 'fragment', fragment: 'alt', label: 'x' });
    if (ifFrag.kind !== 'fragment') throw new Error('expected fragment');
    const bCall = ifFrag.sections[0]!.statements[0]!;
    expect(bCall).toMatchObject({ kind: 'sync', from: 'A', to: 'B', method: 'method' });
    if (bCall.kind !== 'sync') throw new Error('expected sync');
    const selfCall = bCall.statements[0]!;
    expect(selfCall).toMatchObject({ kind: 'sync', from: 'B', to: 'B', method: 'selfCall' });
    if (selfCall.kind !== 'sync') throw new Error('expected sync');
    expect(selfCall.statements[0]).toMatchObject({
      kind: 'return',
      from: 'B',
      to: 'B',
      label: 'X',
    });
  });

  it('parses BookLibService Borrow demo (sync, assignment, if, try/catch/finally, create, return)', () => {
    const src = `zenuml
BookLibService.Borrow(id) {
  User = Session.GetUser()
  if(User.isActive) {
    try {
      BookRepository.Update(id, onLoan, User)
      receipt = new Receipt(id, dueDate)
    } catch (BookNotFoundException) {
      ErrorService.onException(BookNotFoundException)
    } finally {
      Connection.close()
    }
  }
  return receipt
}`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.participants.map((p) => p.id)).toEqual([
      'BookLibService',
      'Session',
      'BookRepository',
      'receipt:Receipt',
      'ErrorService',
      'Connection',
    ]);
    const receiptParticipant = res.model.participants.find((p) => p.id === 'receipt:Receipt');
    expect(receiptParticipant?.createdBy).toBeDefined();

    const borrow = res.model.statements[0]!;
    if (borrow.kind !== 'sync') throw new Error('expected sync');
    expect(borrow.method).toBe('Borrow');
    expect(borrow.args).toBe('id');
    expect(borrow.statements[0]).toMatchObject({
      kind: 'sync',
      from: 'BookLibService',
      to: 'Session',
      method: 'GetUser',
      assignee: 'User',
    });
    const ifFrag = borrow.statements[1]!;
    if (ifFrag.kind !== 'fragment') throw new Error('expected alt');
    const tryFrag = ifFrag.sections[0]!.statements[0]!;
    if (tryFrag.kind !== 'fragment') throw new Error('expected try');
    expect(tryFrag.fragment).toBe('try');
    expect(tryFrag.sections.map((s) => [s.kind, s.label])).toEqual([
      ['try', undefined],
      ['catch', 'BookNotFoundException'],
      ['finally', undefined],
    ]);
    expect(tryFrag.sections[0]!.statements[1]).toMatchObject({
      kind: 'create',
      from: 'BookLibService',
      to: 'receipt:Receipt',
      args: 'id, dueDate',
      assignee: 'receipt',
    });
    expect(borrow.statements[2]).toMatchObject({
      kind: 'return',
      from: 'BookLibService',
      to: IMPLICIT_STARTER,
      label: 'receipt',
    });
  });

  it('parses SPA Authentication demo (title, multiline markdown comments, quoted participants, URLs)', () => {
    const src = `zenuml
      title Async Messages (SPA Authentication)
      // \`\`\`
      // GET https://\${account.namespace}/authorize/?
      // response_type=token
      // &client_id=\${account.clientId}
      // \`\`\`
      Browser->Auth0: 1. initiate the authentication
      Auth0->"Identity Provider": 2. OAuth2 / SAML, etc
      "Identity Provider"->"Identity Provider": 3. user gets authenticated
      Auth0->Browser: 4. redirect to \${YOUR_CALLBACK_URL}/#id_token=e68...
      Browser->"Your API": 6. call API sending JWT in Authorization header`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.title).toBe('Async Messages (SPA Authentication)');
    expect(res.model.hasImplicitStarter).toBe(false);
    expect(res.model.participants.map((p) => p.id)).toEqual([
      'Browser',
      'Auth0',
      'Identity Provider',
      'Your API',
    ]);
    expect(res.model.statements).toHaveLength(5);
    expect(res.model.statements[0]).toMatchObject({
      kind: 'async',
      from: 'Browser',
      to: 'Auth0',
      label: '1. initiate the authentication',
      comment:
        '```\nGET https://${account.namespace}/authorize/?\nresponse_type=token\n&client_id=${account.clientId}\n```',
    });
    expect(res.model.statements[3]).toMatchObject({
      kind: 'async',
      from: 'Auth0',
      to: 'Browser',
      label: '4. redirect to ${YOUR_CALLBACK_URL}/#id_token=e68...',
    });
  });

  it('parses all annotators, stereotypes, aliases, colors, widths and groups', () => {
    const src = `zenuml
      @Actor A as Alice #E0F7FA
      @Boundary B as "API Gateway"
      @Control C
      @Entity E
      @Database DB
      @Collections Col
      @Queue Q
      @Cloud AWS
      @EC2 <<compute>> Web 140
      group Backend #F5F5F5 {
        @Database DB2 as "Read Replica"
        Worker
      }
      A->DB: query`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    const byId = new Map(res.model.participants.map((p) => [p.id, p]));
    expect(byId.get('A')).toMatchObject({
      label: 'Alice',
      kind: 'actor',
      annotator: 'Actor',
      color: '#E0F7FA',
      explicit: true,
    });
    expect(byId.get('B')).toMatchObject({ label: 'API Gateway', kind: 'boundary' });
    expect(byId.get('C')).toMatchObject({ kind: 'control' });
    expect(byId.get('E')).toMatchObject({ kind: 'entity' });
    expect(byId.get('DB')).toMatchObject({ kind: 'database' });
    expect(byId.get('Col')).toMatchObject({ kind: 'collections' });
    expect(byId.get('Q')).toMatchObject({ kind: 'queue' });
    expect(byId.get('AWS')).toMatchObject({ kind: 'cloud' });
    expect(byId.get('Web')).toMatchObject({
      kind: 'participant',
      annotator: 'EC2',
      stereotype: 'compute',
      width: 140,
    });
    expect(res.model.groups).toHaveLength(1);
    expect(res.model.groups[0]).toMatchObject({
      id: 'g:1',
      label: 'Backend',
      color: '#F5F5F5',
      participants: ['DB2', 'Worker'],
    });
    expect(byId.get('DB2')?.groupId).toBe('g:1');
    expect(byId.get('Worker')?.groupId).toBe('g:1');
  });

  it('ends the declaration head at an explicit parenthesized starter', () => {
    const { model, diagnostics } = parseZenuml('zenuml\n@Starter(User)\nGateway\nGateway.submit()');
    expect(diagnostics).toEqual([]);
    expect(model.participants.map((p) => p.id)).toEqual(['User', 'Gateway']);
    expect(model.statements).toMatchObject([
      { kind: 'sync', from: 'User', to: 'User', method: 'Gateway' },
      { kind: 'sync', from: 'User', to: 'Gateway', method: 'submit' },
    ]);
  });

  it('supports explicit @Starter(User) and @Starter User declarations', () => {
    const res1 = parseZenuml(`zenuml
      @Starter(User)
      A.method()`);
    expect(res1.diagnostics).toEqual([]);
    expect(res1.model.starter).toBe('User');
    expect(res1.model.hasImplicitStarter).toBe(false);
    expect(res1.model.statements[0]).toMatchObject({ kind: 'sync', from: 'User', to: 'A' });

    const res2 = parseZenuml(`zenuml
      @Starter @Actor Customer
      OrderService.place()`);
    expect(res2.diagnostics).toEqual([]);
    expect(res2.model.starter).toBe('Customer');
    expect(res2.model.hasImplicitStarter).toBe(false);
    const cust = res2.model.participants.find((p) => p.id === 'Customer');
    expect(cust).toMatchObject({ isStarter: true, kind: 'actor' });
  });

  it('parses all reply forms: typed assignment, return, @return/@reply and -->', () => {
    const src = `zenuml
      title Reply message
      a = A.SyncMessage()
      SomeType b = A.SyncMessage
      const c = await A.fetch(1)
      Client->A.method() {
        B.method() {
          if(condition) {
            return x1
            // return early
            @return
            A->Client: x11
          }
        }
        @reply A->Client: x2
        A-->Client: x3
      }`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.statements[0]).toMatchObject({ kind: 'sync', assignee: 'a' });
    expect(res.model.statements[1]).toMatchObject({
      kind: 'sync',
      assigneeType: 'SomeType',
      assignee: 'b',
      method: 'SyncMessage',
    });
    expect(res.model.statements[2]).toMatchObject({ kind: 'sync', assignee: 'c', args: '1' });

    const clientCall = res.model.statements[3]!;
    if (clientCall.kind !== 'sync') throw new Error('expected sync');
    expect(clientCall.from).toBe('Client');
    expect(clientCall.to).toBe('A');
    const bCall = clientCall.statements[0]!;
    if (bCall.kind !== 'sync') throw new Error('expected sync');
    const ifFrag = bCall.statements[0]!;
    if (ifFrag.kind !== 'fragment') throw new Error('expected fragment');
    expect(ifFrag.sections[0]!.statements[0]).toMatchObject({
      kind: 'return',
      from: 'B',
      to: 'A',
      label: 'x1',
    });
    expect(ifFrag.sections[0]!.statements[1]).toMatchObject({
      kind: 'return',
      from: 'A',
      to: 'Client',
      label: 'x11',
      explicitArrow: true,
      comment: 'return early',
    });
    expect(clientCall.statements[1]).toMatchObject({
      kind: 'return',
      from: 'A',
      to: 'Client',
      label: 'x2',
      explicitArrow: true,
    });
    expect(clientCall.statements[2]).toMatchObject({
      kind: 'return',
      from: 'A',
      to: 'Client',
      label: 'x3',
      explicitArrow: true,
    });
  });

  it('parses all fragment kinds: if/else if/else, while, for, forEach, loop, opt, par, critical, section', () => {
    const src = `zenuml
      if (a) {
        A->B: branch 1
      } else if (b) {
        A->B: branch 2
      } else {
        A->B: branch 3
      }
      while (running) { A.tick() }
      for (i = 0) { A.step() }
      forEach (item) { A.process(item) }
      foreach (item) { A.process2(item) }
      loop (retry) { A.ping() }
      opt { A->B: maybe }
      par {
        A->B: left
        A->C: right
      }
      critical ("atomic") { A.commit() }
      section "Phase 1" { A.init() }
      frame "Phase 2" { A.run() }`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    const frags = res.model.statements.map((s) =>
      s.kind === 'fragment' ? [s.fragment, s.sections.map((sec) => sec.kind)] : [s.kind]
    );
    expect(frags).toEqual([
      ['alt', ['if', 'else if', 'else']],
      ['loop', ['while']],
      ['loop', ['for']],
      ['loop', ['forEach']],
      ['loop', ['foreach']],
      ['loop', ['loop']],
      ['opt', ['opt']],
      ['par', ['par']],
      ['critical', ['critical']],
      ['section', ['section']],
      ['section', ['frame']],
    ]);
  });

  it('parses ref, divider, comments ignored on participants, front matter and accessibility', () => {
    const src = `---
title: Front Matter Title
---
zenuml
  accTitle: Accessible Title
  accDescr {
    Line one
    Line two
  }
  // comment on participant is ignored
  BookService
  // comment on message
  // **Markdown** supported
  BookService.getBook()
  == Checkout ==
  ref ("Payment Flow", BookService, Payment)`;
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.title).toBe('Front Matter Title');
    expect(res.model.accTitle).toBe('Accessible Title');
    expect(res.model.accDescr).toBe('Line one\nLine two');
    expect(res.model.statements[0]).toMatchObject({
      kind: 'sync',
      to: 'BookService',
      method: 'getBook',
      comment: 'comment on message\n**Markdown** supported',
    });
    expect(res.model.statements[1]).toMatchObject({ kind: 'divider', label: 'Checkout' });
    expect(res.model.statements[2]).toMatchObject({
      kind: 'ref',
      participants: ['BookService', 'Payment'],
      label: 'Payment Flow',
    });

    const labels = zenumlLabels(res.model);
    expect(labels).toContain('Front Matter Title');
    expect(labels).toContain('BookService');
    expect(labels).toContain('Checkout');
    expect(labels).toContain('Payment Flow');
    expect(labels).toContain('getBook');
  });

  it('supports probe at offset 0 on empty input and emits folding spans for blocks', () => {
    const emptyProbe = parseZenuml('', { probe: 0 });
    expect(emptyProbe.probe?.expected).toContain(T.Header);

    const folded = parseZenuml('zenuml\n  A.run() {\n    if (x) {\n      B.go()\n    }\n  }');
    expect(folded.diagnostics).toEqual([]);
    expect(folded.statements.some((s) => s.kind === 'sync' && (s.children?.length ?? 0) > 0)).toBe(
      true
    );
  });

  it('enforces maxNodes, maxEdges and maxDepth limits', () => {
    const nodesRes = parseZenuml('zenuml\n  A\n  B\n  C', { maxNodes: 2 });
    expect(nodesRes.diagnostics.some((d) => d.code === 'NODE_LIMIT')).toBe(true);

    const edgesRes = parseZenuml('zenuml\n  A->B: 1\n  B->A: 2\n  A->B: 3', { maxEdges: 2 });
    expect(edgesRes.diagnostics.some((d) => d.code === 'EDGE_LIMIT')).toBe(true);

    const depthRes = parseZenuml(
      'zenuml\n  if (a) {\n    if (b) {\n      if (c) {\n        A.x()\n      }\n    }\n  }',
      {
        maxDepth: 2,
      }
    );
    expect(depthRes.diagnostics.some((d) => d.code === 'DEPTH_LIMIT')).toBe(true);
  });

  it('decodes backslash and doubled-quote escapes in quoted labels and flags unclosed strings', () => {
    const src = [
      'zenuml',
      '  A as "Line1\\nLine2\\t\\\\end\\r\\x"',
      '  B as "Say ""hi"" and \\"bye\\""',
      '  A->B: ok',
    ].join('\n');
    const res = parseZenuml(src);
    expect(res.diagnostics).toEqual([]);
    expect(res.model.participants.find((p) => p.id === 'A')?.label).toBe('Line1\nLine2\t\\end\rx');
    expect(res.model.participants.find((p) => p.id === 'B')?.label).toBe('Say "hi" and "bye"');

    const unclosed = parseZenuml('zenuml\n  A as "trailing\\\\\\"');
    expect(unclosed.diagnostics.length).toBeGreaterThan(0);
  });
});
