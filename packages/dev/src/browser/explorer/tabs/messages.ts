/**
 * The Messages list the Diagram and ASCII tabs share: one entry per render warning or, when a
 * render failed, per `MermaidError` diagnostic. Each entry is a `[data-message]` with
 * `data-severity` and `data-code` (and `data-source` when a tab shows more than one render);
 * clicking one that has a position opens the Editor tab there.
 */
import { css, html, nothing, type TemplateResult } from 'lit';
import type { Outcome } from '../render.ts';

/** One entry of the Messages list. `line`/`column` are 1-based. */
export interface Message {
  readonly severity: 'error' | 'warning' | 'info';
  readonly code: string;
  readonly message: string;
  readonly line?: number;
  readonly column?: number;
  /** Extra context, e.g. a config warning's key path and source. */
  readonly detail?: string;
  /** Which render it came from (`svg`, `ascii`), where a tab lists more than one. */
  readonly source?: string;
}

/** The 1-based line and column of a UTF-16 `offset` into `text`. */
function position(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, offset));
  const line = before.split('\n').length;
  return { line, column: before.length - before.lastIndexOf('\n') };
}

function failureMessages(
  outcome: Extract<Outcome<unknown>, { readonly ok: false }>,
  text: string
): Message[] {
  const err = outcome.mermaidError;
  if (!err) return [{ severity: 'error', code: 'ERROR', message: outcome.error.message }];
  if (err.diagnostics.length === 0) {
    return [
      {
        severity: 'error',
        code: err.code,
        message: err.message,
        ...(err.offset || err.length ? { line: err.line, column: err.column } : {}),
      },
    ];
  }
  return err.diagnostics.map((d) => ({
    severity: d.severity,
    code: d.code,
    message: d.message,
    ...position(text, d.range.start),
  }));
}

/** The Messages entries for one render outcome of `text`. */
export function messagesOf(outcome: Outcome<unknown> | undefined, text: string): Message[] {
  if (!outcome) return [];
  if (!outcome.ok) return failureMessages(outcome, text);
  return outcome.warnings.map((w) => ({
    severity: 'warning',
    code: w.code,
    message: w.message,
    ...(w.path || w.source
      ? { detail: [w.path, w.source && `(${w.source})`].filter(Boolean).join(' ') }
      : {}),
  }));
}

export const messageStyles = css`
  .message {
    all: unset;
    display: grid;
    grid-template-columns: auto auto auto 1fr;
    gap: 2px 8px;
    align-items: baseline;
    padding: 6px 8px;
    border-radius: 6px;
    border-left: 3px solid var(--sl-color-neutral-400);
    background: var(--sl-color-neutral-50);
    font-size: var(--sl-font-size-small);
    white-space: pre-wrap;
    word-break: break-word;
  }
  .message[data-severity='error'] {
    border-left-color: var(--sl-color-danger-500);
  }
  .message[data-severity='warning'] {
    border-left-color: var(--sl-color-warning-500);
  }
  button.message {
    cursor: pointer;
  }
  button.message:hover,
  button.message:focus-visible {
    background: var(--sl-color-neutral-100);
  }
  .code {
    font-family: var(--sl-font-mono);
    font-weight: var(--sl-font-weight-semibold);
  }
  .at,
  .source {
    font-family: var(--sl-font-mono);
    color: var(--sl-color-neutral-500);
  }
  .text {
    grid-column: 1 / -1;
  }
`;

/** One `[data-message]` entry; with a position it is a button that calls `open` with it. */
export function renderMessage(
  m: Message,
  open: (at: { readonly line: number; readonly column: number }) => void
): TemplateResult {
  const at = m.line === undefined ? nothing : html`<span class="at">${m.line}:${m.column}</span>`;
  const source = m.source ? html`<span class="source">${m.source}</span>` : nothing;
  const body = html`${source}<span class="code">${m.code}</span>${at}<span class="detail"
      >${m.detail ?? ''}</span
    ><span class="text">${m.message}</span>`;
  if (m.line === undefined) {
    return html`<div
      class="message"
      data-message
      data-severity=${m.severity}
      data-code=${m.code}
      data-source=${m.source ?? nothing}
    >
      ${body}
    </div>`;
  }
  const at1 = { line: m.line, column: m.column ?? 1 };
  return html`<button
    class="message"
    data-message
    data-severity=${m.severity}
    data-code=${m.code}
    data-source=${m.source ?? nothing}
    title="Open in Editor at ${at1.line}:${at1.column}"
    @click=${() => open(at1)}
  >
    ${body}
  </button>`;
}
