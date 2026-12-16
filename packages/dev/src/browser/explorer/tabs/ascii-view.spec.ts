/**
 * What the ASCII tab shows (#9310): the text with a `columns × rows · N warnings` line, or the
 * render's error, whatever the type; a ruler over the columns; and both renders' Messages,
 * each marked with its source.
 */
import { MermaidError, UnsupportedFormatError, type TextRenderResult, type Warning } from 'mermaid';
import { describe, expect, it } from 'vitest';
import type { AsciiOutcome, RenderOutcome } from '../render.ts';
import { asciiMessages, asciiPane, copyText, rulerLines } from './ascii-view.ts';

const warning = (code: string): Warning => ({ code, message: `${code} happened` }) as Warning;

const text = (warnings: Warning[] = []): AsciiOutcome => {
  const result: TextRenderResult = {
    format: 'ascii',
    text: '┌───┐\n│ A │\n└───┘',
    columns: 5,
    rows: 3,
    diagramType: 'flowchart-v2',
    warnings,
  };
  return { ok: true, result, warnings, ms: 1 };
};

const failed = (error: Error): AsciiOutcome =>
  error instanceof MermaidError
    ? { ok: false, error, mermaidError: error, ms: 1 }
    : { ok: false, error, ms: 1 };

describe('asciiPane', () => {
  it('is empty before the first render', () => {
    expect(asciiPane(undefined)).toEqual({ kind: 'empty' });
  });

  it('shows the text and a columns × rows · warnings summary', () => {
    expect(asciiPane(text())).toEqual({
      kind: 'text',
      text: '┌───┐\n│ A │\n└───┘',
      columns: 5,
      summary: '5 × 3 · 0 warnings',
    });
    expect(asciiPane(text([warning('ASCII_DROPPED')]))).toMatchObject({
      summary: '5 × 3 · 1 warning',
    });
  });

  it('shows an unsupported type as the error the render gave, like any other', () => {
    expect(asciiPane(failed(new UnsupportedFormatError('pie', 'ascii')))).toEqual({
      kind: 'error',
      code: 'UNSUPPORTED_FORMAT',
      message: 'Diagram type "pie" cannot be rendered as ascii.',
    });
    expect(asciiPane(failed(new Error('boom')))).toEqual({
      kind: 'error',
      code: 'ERROR',
      message: 'boom',
    });
  });
});

describe('rulerLines', () => {
  it('marks every tenth column above the units', () => {
    expect(rulerLines(12)).toEqual(['         1', '123456789012']);
    expect(rulerLines(0)).toEqual(['', '']);
  });
});

describe('asciiMessages', () => {
  it('lists both renders, the SVG first, each marked with its source', () => {
    const svg: RenderOutcome = {
      ok: true,
      result: { svg: '<svg/>', diagramType: 'pie', width: 1, height: 1, warnings: [] },
      warnings: [warning('ICON_NOT_RENDERED')],
      ms: 1,
    };
    const ctx = { outcome: svg, text: 'pie' };
    const messages = asciiMessages(ctx, failed(new UnsupportedFormatError('pie', 'ascii')));
    expect(messages.map((m) => [m.source, m.severity, m.code])).toEqual([
      ['svg', 'warning', 'ICON_NOT_RENDERED'],
      ['ascii', 'error', 'UNSUPPORTED_FORMAT'],
    ]);
  });

  it('marks text-output warnings as ascii', () => {
    const messages = asciiMessages(undefined, text([warning('ASCII_TOO_WIDE')]));
    expect(messages).toEqual([
      expect.objectContaining({ source: 'ascii', code: 'ASCII_TOO_WIDE', severity: 'warning' }),
    ]);
  });
});

describe('copyText', () => {
  it('copies the text', async () => {
    const copied: string[] = [];
    const clipboard = { writeText: (t: string) => Promise.resolve(void copied.push(t)) };
    await expect(copyText('┌─┐', clipboard)).resolves.toBe('Copied');
    expect(copied).toEqual(['┌─┐']);
  });

  it('says so when the page has no clipboard (plain http on another host)', async () => {
    await expect(copyText('x', undefined)).resolves.toBe('Clipboard needs https or localhost');
  });

  it('says so when the browser refuses', async () => {
    const clipboard = { writeText: () => Promise.reject(new Error('denied')) };
    await expect(copyText('x', clipboard)).resolves.toBe('Clipboard blocked');
  });
});
