/**
 * The Messages entries the Diagram and ASCII tabs share: an entry with a position is a button
 * that opens the Editor there; one without is a plain block.
 */
import type { TemplateResult } from 'lit';
import { describe, expect, it } from 'vitest';
import { messageAt, renderMessage, type Message, type MessageAt } from './messages.ts';

const base: Message = { severity: 'error', code: 'SYNTAX', message: 'Unexpected token' };

/** The template's markup with its bound values in place, for asserting on what it shows. */
function flatten(value: unknown): string {
  if (typeof value === 'object' && value !== null && 'strings' in value) {
    const t = value as TemplateResult;
    return t.strings.reduce(
      (out, s, i) => out + s + (i < t.values.length ? flatten(t.values[i]) : ''),
      ''
    );
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

const clickHandler = (t: TemplateResult) =>
  t.values.find((v) => typeof v === 'function') as (() => void) | undefined;

describe('messageAt', () => {
  it('has no position without a line', () => {
    expect(messageAt(base)).toBeUndefined();
  });

  it('defaults the column to 1', () => {
    expect(messageAt({ ...base, line: 3 })).toEqual({ line: 3, column: 1 });
    expect(messageAt({ ...base, line: 3, column: 7 })).toEqual({ line: 3, column: 7 });
  });
});

describe('renderMessage', () => {
  it('renders a message without a position as a plain block', () => {
    const t = renderMessage({ ...base, detail: 'flowchart.curve' }, () => undefined);
    const markup = flatten(t);
    expect(markup).toMatch(/^<div/);
    expect(markup).toContain('SYNTAX');
    expect(markup).toContain('flowchart.curve');
    expect(markup).not.toContain('class="at"');
    expect(clickHandler(t)).toBeUndefined();
  });

  it('renders a message with a position as a button that opens it', () => {
    const opened: MessageAt[] = [];
    const t = renderMessage({ ...base, line: 2, column: 5, source: 'ascii' }, (at) =>
      opened.push(at)
    );
    const markup = flatten(t);
    expect(markup).toMatch(/^<button/);
    expect(markup).toContain('2:5');
    expect(markup).toContain('ascii');
    clickHandler(t)?.();
    expect(opened).toEqual([{ line: 2, column: 5 }]);
  });
});
