import { describe, expect, it } from 'vitest';
import { detectAgentflow } from './detect.ts';
import { parseAgentflow } from './parser.ts';

/**
 * The header keyword (mermaid-js/mermaid#8834, in mermaid 12.4.0; mermaid-js/mermaid-v13#1640):
 * `agentflow`, with `agentflow-beta` as its alias. The cases are those of v12's
 * `afDetector.spec.ts` and `agentflow-keyword.spec.ts`.
 */
const HEADERS = ['agentflow', 'agentflow-beta'];

const read = (src: string) => {
  const { model, diagnostics } = parseAgentflow(src);
  return {
    errors: diagnostics.filter((d) => d.severity === 'error').map((d) => d.code),
    direction: model.direction,
    ids: model.vertices.map((v) => v.id),
    edges: model.edges.map((e) => `${e.start}>${e.end}`),
  };
};

describe('agentflow detection', () => {
  it.each([
    ['the bare keyword', 'agentflow TB\n  a --> b'],
    ['the bare keyword with no direction', 'agentflow\n  a --> b'],
    ['the bare keyword after leading whitespace', '\n  agentflow LR\n  a --> b'],
    ['the beta keyword', 'agentflow-beta TB\n  a --> b'],
    ['the beta keyword with no direction', 'agentflow-beta\n  a --> b'],
    ['the keyword alone', 'agentflow'],
    ['the keyword before `;`', 'agentflow;a --> b'],
  ])('detects %s', (_, text) => {
    expect(detectAgentflow(text)).toBe(true);
  });

  it.each([
    ['a flowchart', 'flowchart TB\n  a --> b'],
    ['a longer word starting with the keyword', 'agentflows TB\n  a --> b'],
    ['an unknown suffix', 'agentflow-alpha TB\n  a --> b'],
    ['an underscore suffix', 'agentflow_beta TB\n  a --> b'],
    ['a flowchart with a node called agentflow', 'flowchart TB\n  agentflow --> b'],
    ['a longer word starting with the alias', 'agentflow-betas\n  a'],
    ['another case', 'Agentflow\n  a'],
    // v12's detector wants a blank, a `;` or the end after either keyword.
    ['a comment glued to the keyword', 'agentflow-beta%% c\n  a'],
    ['a bracket glued to the keyword', 'agentflow["x"]'],
  ])('does not detect %s', (_, text) => {
    expect(detectAgentflow(text)).toBe(false);
  });
});

describe('a comment glued to the header', () => {
  // The detector no longer takes `agentflow-beta%% c` (above). Nothing that rendered is lost:
  // the parser rejected it already, as v12's direction state has no comment rule.
  it.each(HEADERS)('is a syntax error after `%s`', (header) => {
    expect(read(`${header}%% c\n  a`).errors).not.toEqual([]);
  });
});

describe.each(HEADERS)('an agentflow under the `%s` header', (header) => {
  it('keeps the direction', () => {
    expect(read(`${header} LR\n  a --> b`)).toEqual({
      errors: [],
      direction: 'LR',
      ids: ['a', 'b'],
      edges: ['a>b'],
    });
  });

  it('defaults the direction when the header has none', () => {
    const r = read(`${header}\n  a --> b`);
    expect(r).toEqual({ errors: [], direction: 'TB', ids: ['a', 'b'], edges: ['a>b'] });
    // Alone, with a line break, and before a `;`.
    expect(read(header).errors).toEqual([]);
    expect(read(`${header}\n`).errors).toEqual([]);
    expect(read(`${header} TB;a --> b`).edges).toEqual(['a>b']);
  });

  it('reads the header after a leading comment', () => {
    expect(read(`%% leading comment\n${header} TB\n  a --> b`)).toEqual({
      errors: [],
      direction: 'TB',
      ids: ['a', 'b'],
      edges: ['a>b'],
    });
  });

  it('reads flows, connectors and metadata', () => {
    const { model, diagnostics } = parseAgentflow(
      [
        `${header} TB`,
        '  connector github["GitHub"]',
        '  flow triage["Issue triage"]',
        '    read["Read new issues"]@{ instruction: "List the issues." }',
        '    read -.- github',
        '  end',
      ].join('\n')
    );
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(model.connectors).toEqual(['github']);
    expect(model.flows.map((f) => f.id)).toEqual(['triage']);
    expect(model.edges.map((e) => `${e.start}>${e.end}`)).toEqual(['read>github']);
  });

  it.each(['agentflow', 'agentflow_runner', 'agentflows', 'my_agentflow'])(
    'takes `%s` as a node id',
    (id) => {
      expect(read(`${header} TB\n  ${id} --> b\n  b --> ${id}`)).toEqual({
        errors: [],
        direction: 'TB',
        ids: [id, 'b'],
        edges: [`${id}>b`, `b>${id}`],
      });
    }
  );

  it('takes `agentflow["…"]` as a labelled node', () => {
    const { model, diagnostics } = parseAgentflow(
      `${header} TB\n  agentflow["An agentflow"] --> b`
    );
    expect(diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(model.vertices.map((v) => [v.id, v.text])).toEqual([
      ['agentflow', 'An agentflow'],
      ['b', 'b'],
    ]);
  });

  it('takes a later `agentflow` on its own line as a node, not as a second header', () => {
    expect(read(`${header} LR\n  agentflow\n  agentflow --> b`)).toEqual({
      errors: [],
      direction: 'LR',
      ids: ['agentflow', 'b'],
      edges: ['agentflow>b'],
    });
  });
});

describe('agentflow header errors', () => {
  it('names `agentflow` as the header, and `agentflow-beta` as its alias', () => {
    const { diagnostics } = parseAgentflow('agentflows TB\n  a --> b');
    const first = diagnostics.find((d) => d.severity === 'error');
    expect(first?.message).toContain('`agentflow`');
    expect(first?.message).toContain('`agentflow-beta`');
  });

  it.each(HEADERS)('quotes `%s` when a comment follows it', (header) => {
    const { diagnostics } = parseAgentflow(`${header} %% c\n  a`);
    const first = diagnostics.find((d) => d.severity === 'error');
    expect(first?.code).toBe('HEADER_COMMENT');
    expect(first?.message).toContain(`\`${header} TB %% …\``);
    expect(first?.message).not.toContain(header === 'agentflow' ? 'agentflow-beta' : '`agentflow`');
  });
});
