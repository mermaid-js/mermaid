import { describe, expect, it } from 'vitest';
import { capturedV12, loadCapture } from './reader.ts';
import { SELF_CHECK, selfCheckProblems } from './self-check.ts';

/**
 * The model capturer's self-check (`self-check.ts`) over what the capture holds: the command
 * ran it against v12 before writing, and here the captured models of its cases must pass it
 * too. Loads no v12.
 */
describe("the model capturer's self-check", () => {
  const capture = loadCapture('flowchart');

  it.each(SELF_CHECK)('$id: the captured model passes', (c) => {
    const v12 = capturedV12(capture, c, c.adapter.id);
    expect(v12.accepted).toBe(true);
    expect(selfCheckProblems(c, v12.accepted ? v12.model : undefined)).toEqual([]);
  });

  it('fails a model with one field wrong', () => {
    const c = SELF_CHECK[0]!;
    const v12 = capturedV12(capture, c, c.adapter.id);
    const model = structuredClone((v12 as { model: { vertices: { text: string }[] } }).model);
    model.vertices[1]!.text = 'square';
    expect(selfCheckProblems(c, model)).toEqual([
      'self-check/flowchart-snapshot: vertices[1].text',
    ]);
  });
});
