import { describe, expect, it } from 'vitest';
import { parseZenuml } from './index.ts';

const parse = (body: string) => parseZenuml(`zenuml\n${body}`);
const errors = (body: string) =>
  parse(body)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
const participants = (body: string) =>
  parse(body).model.participants.map((p) => [p.id, p.label, p.kind, p.groupId ?? '']);

/**
 * Several participants on one line, as ZenUML has read them since 2021: the head of a diagram is
 * a list of declarations, and a line break between two of them is optional.
 */
describe('several participants on one line', () => {
  it('declares each name of `A B C`', () => {
    expect(errors('A B C')).toEqual([]);
    expect(participants('A B C')).toEqual([
      ['A', 'A', 'participant', ''],
      ['B', 'B', 'participant', ''],
      ['C', 'C', 'participant', ''],
    ]);
  });

  it('keeps each declaration its own annotator, stereotype, colour and width', () => {
    const body = '@Actor A @Database B <<svc>> C #fff D 120 E';
    expect(errors(body)).toEqual([]);
    const model = parse(body).model;
    expect(model.participants.map((p) => [p.id, p.kind])).toEqual([
      ['A', 'actor'],
      ['B', 'database'],
      ['C', 'participant'],
      ['D', 'participant'],
      ['E', 'participant'],
    ]);
    expect(model.participants[2]?.stereotype).toBe('svc');
    expect(model.participants[2]?.color).toBe('#fff');
    expect(model.participants[3]?.width).toBe(120);
  });

  it('reads an alias as one word, so `A as X Y` declares A (shown as X) and Y', () => {
    expect(errors('A as X Y')).toEqual([]);
    expect(participants('A as X Y')).toEqual([
      ['A', 'X', 'participant', ''],
      ['Y', 'Y', 'participant', ''],
    ]);
  });

  it('applies an explicit alias to a participant after its first message', () => {
    const body = 'API->DB: lookup\nAPI as "Public Gateway"';
    expect(errors(body)).toEqual([]);
    expect(participants(body)).toEqual([
      ['API', 'Public Gateway', 'participant', ''],
      ['DB', 'DB', 'participant', ''],
    ]);
  });

  it('keeps explicit participant styling after its first message', () => {
    const { diagnostics, model } = parse('API->DB: lookup\nAPI #f00 180');
    expect(diagnostics).toEqual([]);
    expect(model.participants[0]).toMatchObject({ id: 'API', color: '#f00', width: 180 });
  });

  it('declares several participants on one line of a group', () => {
    const body = 'group Backend { API DB }\ngroup { Web }\nWeb->API.call()';
    expect(errors(body)).toEqual([]);
    const model = parse(body).model;
    expect(model.groups.map((g) => [g.label ?? '', g.participants])).toEqual([
      ['Backend', ['API', 'DB']],
      ['', ['Web']],
    ]);
  });

  it('still reports a stray token after a declaration', () => {
    expect(errors('A ) B')).toHaveLength(1);
  });
});

describe('a bare `title` line', () => {
  it('is an empty title, not a participant', () => {
    for (const body of ['title', 'title\nA.m()']) {
      const { model, diagnostics } = parse(body);
      expect(diagnostics).toEqual([]);
      expect(model.participants.map((p) => p.id)).not.toContain('title');
    }
  });
});
