/**
 * Regression tests for mermaid-js/mermaid#4293: a sequence diagram fails to
 * parse when a statement line ends with trailing whitespace.
 *
 * Root cause: the lexer's whitespace skip rule (`\s+`) also matched newlines,
 * so `autonumber ` (trailing space) swallowed the NEWLINE token that ends the
 * statement and the parser saw the next statement's first token instead
 * ("Expecting 'NEWLINE', 'NUM', 'off', got 'participant_actor'"). The skip
 * rules now match whitespace except newlines (`[^\S\n]+`), so trailing
 * spaces/tabs no longer eat the line ending.
 */
import { describe, expect, it } from 'vitest';
import mermaidAPI from '../../mermaidAPI.js';
// @ts-ignore: JISON doesn't support types
import parser from './parser/sequenceDiagram.jison';
import { SequenceDB } from './sequenceDb.js';

const parse = (text: string): SequenceDB => {
  const db = new SequenceDB();
  parser.yy = db;
  parser.parse(text);
  return db;
};

describe('trailing whitespace at end of line (#4293)', () => {
  it('parses the issue example: trailing space after autonumber', async () => {
    // The exact diagram from the issue. It must go through mermaidAPI.parse:
    // the `%% Participants` comment line is stripped by cleanupComments
    // before parsing, so the raw parser alone does not reproduce the failure.
    const text = `sequenceDiagram
autonumber 
%% Participants
    actor Patient
`;
    await expect(mermaidAPI.parse(text)).resolves.toBeDefined();
  });

  it('parses autonumber with a trailing space (no comment line)', () => {
    const db = parse(`sequenceDiagram
autonumber 
    actor Patient
`);
    expect([...db.getActors().keys()]).toEqual(['Patient']);
    expect(db.getMessages()[0]).toMatchObject({
      message: { visible: true },
    });
  });

  it('parses autonumber with a start number and trailing space', () => {
    const db = parse(`sequenceDiagram
autonumber 10 
    actor Patient
`);
    expect(db.getMessages()[0]).toMatchObject({
      message: { start: 10, step: 1, visible: true },
    });
  });

  it('parses autonumber with start and step and trailing spaces', () => {
    const db = parse(`sequenceDiagram
autonumber 5 2  
    actor Patient
`);
    expect(db.getMessages()[0]).toMatchObject({
      message: { start: 5, step: 2, visible: true },
    });
  });

  it('parses autonumber off with a trailing space', () => {
    const db = parse(`sequenceDiagram
autonumber off 
    actor Patient
`);
    expect(db.getMessages()[0]).toMatchObject({
      message: { visible: false },
    });
  });

  it('parses autonumber with a trailing tab', () => {
    const db = parse('sequenceDiagram\nautonumber\t\n    actor Patient\n');
    expect([...db.getActors().keys()]).toEqual(['Patient']);
    expect(db.getMessages()[0]).toMatchObject({
      message: { visible: true },
    });
  });

  it('parses autonumber with a trailing space under CRLF line endings', () => {
    const db = parse('sequenceDiagram\r\nautonumber \r\n    actor Patient\r\n');
    expect([...db.getActors().keys()]).toEqual(['Patient']);
    expect(db.getMessages()[0]).toMatchObject({
      message: { visible: true },
    });
  });

  it('keeps a signal inside a loop whose header has a trailing space', () => {
    const db = parse(`sequenceDiagram
loop 
Alice->>Bob: hi
end
`);
    const messages = db.getMessages();
    expect(messages).toContainEqual(
      expect.objectContaining({ type: db.LINETYPE.LOOP_START, message: '' })
    );
    expect(messages).toContainEqual(expect.objectContaining({ from: 'Alice', to: 'Bob' }));
  });
});
