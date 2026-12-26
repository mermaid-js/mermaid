/**
 * The Diagram tab (`dev-tab-diagram`, v12 `diagram-viewer.ts:1433-1452`): the shell's render
 * of the current text and a Messages panel, side by side in an `sl-split-panel`. The split
 * position is kept in localStorage (`devExplorer.viewer.splitPosition`, v12's key, default 75).
 *
 * - The canvas (`.canvas > svg`) shows `ctx.outcome.result.svg` and runs `bindFunctions` on it.
 * - Messages (`./messages.ts`) lists the render's warnings (`RenderResult.warnings`) or, when it
 *   failed, the `MermaidError`'s diagnostics with code, message and line:column.
 * - Below that, `dev-console-panel` (`./console-panel.ts`) captures `console.*`.
 */
import '@shoelace-style/shoelace/dist/components/split-panel/split-panel.js';
import { css, html, type PropertyValues, type TemplateResult } from 'lit';
import { RememberedSplit } from '../settings.ts';
import './console-panel.ts';
import { bindOutcome, canvasOf, ViewerTabElement } from './context.ts';
import { messagesOf, messageStyles, renderMessage } from './messages.ts';

const SPLIT_KEY = 'devExplorer.viewer.splitPosition';
const DEFAULT_SPLIT = 75;

export class DiagramTab extends ViewerTabElement {
  static override styles = [
    messageStyles,
    css`
      :host {
        display: block;
        height: 100%;
        box-sizing: border-box;
        padding: 12px;
      }
      sl-split-panel {
        height: 100%;
        --min: 120px;
        --max: calc(100% - 160px);
      }
      sl-split-panel::part(start),
      sl-split-panel::part(end) {
        min-height: 0;
        overflow: hidden;
      }
      .canvas {
        height: 100%;
        box-sizing: border-box;
        padding: 12px;
        border-radius: 10px;
        background: #fff;
        overflow: auto;
      }
      .canvas.dark {
        background: #0b1020;
      }
      .canvas > svg {
        max-width: 100%;
        height: auto;
      }
      .side {
        display: flex;
        flex-direction: column;
        height: 100%;
        box-sizing: border-box;
        padding-left: 10px;
        gap: 6px;
      }
      h3 {
        margin: 0;
        font-size: var(--sl-font-size-small);
        font-weight: var(--sl-font-weight-semibold);
        color: var(--sl-color-neutral-600);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .messages {
        flex: 0 1 auto;
        max-height: 45%;
        overflow: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .empty {
        color: var(--sl-color-neutral-500);
        font-size: var(--sl-font-size-small);
      }
      dev-console-panel {
        flex: 1;
        min-height: 0;
      }
    `,
  ];

  readonly #split = new RememberedSplit(SPLIT_KEY, DEFAULT_SPLIT);

  override render(): TemplateResult {
    const ctx = this.ctx;
    const { svg, dark } = canvasOf(ctx);
    const messages = messagesOf(ctx?.outcome, ctx?.text ?? '');
    return html`<sl-split-panel
      position=${this.#split.position}
      @sl-reposition=${this.#split.onReposition}
    >
      <div slot="start" class="canvas ${dark ? 'dark' : ''}" .innerHTML=${svg}></div>
      <div slot="end" class="side">
        <h3>Messages</h3>
        <div class="messages" data-messages>
          ${messages.length === 0
            ? html`<div class="empty" data-messages-empty>
                ${ctx?.outcome ? 'No warnings or diagnostics.' : 'Not rendered yet.'}
              </div>`
            : messages.map((m) => renderMessage(m, (at) => ctx?.goto('editor', at)))}
        </div>
        <h3>Console</h3>
        <dev-console-panel></dev-console-panel>
      </div>
    </sl-split-panel>`;
  }

  protected override updated(changed: PropertyValues<this>): void {
    bindOutcome(this.renderRoot, this.ctx, changed.get('ctx'));
  }
}

customElements.define('dev-tab-diagram', DiagramTab);
