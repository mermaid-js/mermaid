/**
 * The ASCII tab (`dev-tab-ascii`, #9310): the shell's SVG render beside the same text rendered
 * as text output (`format: 'ascii'`, R-ASCII-4), for working on a type's text renderer without
 * the CLI.
 *
 * - No special cases per diagram type: every text goes through `ctx.renderAscii`. A type
 *   without text output fails like any other render (`UNSUPPORTED_FORMAT`, R-ASCII-5), and its
 *   error shows in the text pane and in Messages; a type that gains text output shows up here
 *   with no change to the explorer.
 * - The controls (charset, padding, max width) are explicit per-call options (D79, D77, D84);
 *   an unset control leaves the diagram's own `ascii` config in charge. They and the ruler are
 *   kept by `../ascii-settings.ts`.
 * - The text renders only while the tab is active, again whenever the shell's text, settings or
 *   build change, and the latest render wins.
 * - Messages lists both renders' warnings and errors, each marked `svg` or `ascii`
 *   (`ASCII_DROPPED`, `ASCII_SHAPE`, `ASCII_TOO_WIDE` …).
 */
import '@shoelace-style/shoelace/dist/components/split-panel/split-panel.js';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import {
  ASCII_CHARSETS,
  ASCII_PADDINGS,
  asciiRenderOptions,
  loadAsciiSettings,
  parseMaxWidth,
  saveAsciiSettings,
  type AsciiSettings,
} from '../ascii-settings.ts';
import { settingSelect } from '../setting-select.ts';
import { RememberedSplit } from '../settings.ts';
import { asciiMessages, asciiPane, copyText, rulerLines, type AsciiPane } from './ascii-view.ts';
import {
  bindOutcome,
  canvasOf,
  ViewerTabElement,
  type AsciiOutcome,
  type ViewerContext,
} from './context.ts';
import { messageStyles, renderMessage, type Message, type MessageAt } from './messages.ts';

const SPLIT_KEY = 'devExplorer.ascii.splitPosition';
const DEFAULT_SPLIT = 50;

export class AsciiTab extends ViewerTabElement {
  static override properties = {
    ...ViewerTabElement.properties,
    settings: { state: true },
    outcome: { state: true },
    rendering: { state: true },
    copyMessage: { state: true },
  };

  static override styles = [
    messageStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 8px;
        height: 100%;
        box-sizing: border-box;
        padding: 12px;
      }
      .toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 10px;
      }
      .toolbar sl-select {
        width: 130px;
      }
      .toolbar sl-input {
        width: 110px;
      }
      .summary,
      .note,
      .empty {
        color: var(--sl-color-neutral-500);
        font-size: var(--sl-font-size-small);
      }
      .summary {
        margin-left: auto;
        font-family: var(--sl-font-mono);
      }
      sl-split-panel {
        flex: 1;
        min-height: 0;
        --min: 120px;
        --max: calc(100% - 120px);
      }
      sl-split-panel::part(start),
      sl-split-panel::part(end) {
        min-height: 0;
        overflow: hidden;
      }
      .canvas,
      .text-pane {
        height: 100%;
        box-sizing: border-box;
        padding: 12px;
        border-radius: 10px;
        overflow: auto;
      }
      .canvas {
        background: #fff;
      }
      .canvas.dark {
        background: #0b1020;
      }
      .canvas > svg {
        max-width: 100%;
        height: auto;
      }
      .text-pane {
        margin-left: 10px;
        background: var(--sl-color-neutral-50);
      }
      pre {
        margin: 0;
        font-family: var(--sl-font-mono);
        font-size: 13px;
        line-height: 1.25;
        white-space: pre;
        tab-size: 1;
      }
      pre.ruler {
        color: var(--sl-color-neutral-400);
        border-bottom: 1px solid var(--sl-color-neutral-200);
        margin-bottom: 2px;
        user-select: none;
      }
      .error .code {
        color: var(--sl-color-danger-600);
        margin-right: 8px;
      }
      .messages {
        flex: 0 1 auto;
        max-height: 25%;
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
    `,
  ];

  declare settings: AsciiSettings;
  declare outcome: AsciiOutcome | undefined;
  declare rendering: boolean;
  declare copyMessage: string;

  readonly #split = new RememberedSplit(SPLIT_KEY, DEFAULT_SPLIT);
  #lastKey: string | undefined;
  #seq = 0;
  #copyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.settings = loadAsciiSettings();
    this.outcome = undefined;
    this.rendering = false;
    this.copyMessage = '';
  }

  protected override updated(changed: PropertyValues<this>): void {
    bindOutcome(this.renderRoot, this.ctx, changed.get('ctx'));
    void this.#maybeRender();
  }

  /** What the text render depends on, while the tab is showing; `undefined` otherwise. */
  #key(): string | undefined {
    const ctx = this.ctx;
    if (!this.active || !ctx) return undefined;
    return JSON.stringify([ctx.text, ctx.settings, ctx.build, asciiRenderOptions(this.settings)]);
  }

  /** The context to render the text from, when what it depends on changed since the last render. */
  #pending(): ViewerContext | undefined {
    const key = this.#key();
    if (key === undefined || key === this.#lastKey) return undefined;
    this.#lastKey = key;
    return this.ctx;
  }

  async #maybeRender(): Promise<void> {
    const ctx = this.#pending();
    if (!ctx) return;
    const seq = ++this.#seq;
    this.rendering = true;
    const outcome = await ctx.renderAscii(ctx.text, asciiRenderOptions(this.settings));
    if (seq !== this.#seq) return;
    this.outcome = outcome;
    this.rendering = false;
  }

  #set(next: Partial<AsciiSettings>): void {
    this.settings = { ...this.settings, ...next };
    saveAsciiSettings(this.settings);
  }

  #select(name: 'charset' | 'padding', label: string, options: readonly string[]) {
    return settingSelect({
      setting: name === 'charset' ? 'asciiCharset' : 'asciiPadding',
      label,
      value: this.settings[name],
      options,
      onChange: (value) => this.#set({ [name]: value }),
    });
  }

  #renderToolbar(pane: AsciiPane) {
    return html`<div class="toolbar">
      ${this.#select('charset', 'Charset', ASCII_CHARSETS)}
      ${this.#select('padding', 'Padding', ASCII_PADDINGS)}
      <sl-input
        size="small"
        type="number"
        min="1"
        label="Max width"
        placeholder="not set"
        data-setting="asciiWidth"
        value=${this.settings.maxWidth ?? ''}
        @sl-change=${(e: Event) =>
          this.#set({ maxWidth: parseMaxWidth((e.target as HTMLInputElement).value) })}
      ></sl-input>
      <sl-checkbox
        size="small"
        data-ascii="ruler"
        ?checked=${this.settings.ruler}
        @sl-change=${(e: Event) => this.#set({ ruler: (e.target as HTMLInputElement).checked })}
        >Ruler</sl-checkbox
      >
      <sl-button
        size="small"
        data-ascii="copy"
        ?disabled=${pane.kind !== 'text'}
        @click=${() => void this.#copy(pane)}
      >
        <sl-icon slot="prefix" name="clipboard"></sl-icon>
        Copy
      </sl-button>
      <span class="note" data-ascii-copy-message>${this.copyMessage}</span>
      <span class="summary" data-ascii-summary>${this.#summary(pane)}</span>
    </div>`;
  }

  async #copy(pane: AsciiPane): Promise<void> {
    if (pane.kind !== 'text') return;
    // Undefined outside a secure context, whatever the DOM typings say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    this.copyMessage = await copyText(pane.text, clipboard);
    clearTimeout(this.#copyTimer);
    this.#copyTimer = setTimeout(() => (this.copyMessage = ''), 2500);
  }

  #summary(pane: AsciiPane): string {
    if (this.rendering) return 'rendering…';
    return pane.kind === 'text' ? pane.summary : '';
  }

  #renderText(pane: AsciiPane): TemplateResult {
    if (pane.kind === 'empty') return html`<div class="empty">Not rendered yet.</div>`;
    if (pane.kind === 'error') {
      return html`<div class="error" data-ascii-error data-code=${pane.code}>
        <span class="code">${pane.code}</span>${pane.message}
      </div>`;
    }
    const ruler = this.settings.ruler
      ? html`<pre class="ruler" data-ascii-ruler>${rulerLines(pane.columns).join('\n')}</pre>`
      : nothing;
    return html`${ruler}
      <pre data-ascii-text>${pane.text}</pre>`;
  }

  readonly #openInEditor = (at: MessageAt): void => this.ctx?.goto('editor', at);

  #renderMessages(messages: readonly Message[]) {
    if (messages.length === 0) {
      return html`<div class="empty" data-messages-empty>No warnings or diagnostics.</div>`;
    }
    return messages.map((m) => renderMessage(m, this.#openInEditor));
  }

  override render(): TemplateResult {
    const { svg, dark } = canvasOf(this.ctx);
    const pane = asciiPane(this.outcome);
    return html`${this.#renderToolbar(pane)}
      <sl-split-panel position=${this.#split.position} @sl-reposition=${this.#split.onReposition}>
        <div slot="start" class=${classMap({ canvas: true, dark })} .innerHTML=${svg}></div>
        <div slot="end" class="text-pane">${this.#renderText(pane)}</div>
      </sl-split-panel>
      <div class="messages" data-messages>
        ${this.#renderMessages(asciiMessages(this.ctx, this.outcome))}
      </div>
      <div class="note">
        Wide characters (CJK, emoji) can look out of line in a browser font even when their cell
        widths are right (R-ASCII-7).
      </div>`;
  }
}

customElements.define('dev-tab-ascii', AsciiTab);
