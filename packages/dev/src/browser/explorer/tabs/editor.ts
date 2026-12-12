/**
 * The Editor tab (`dev-tab-editor`): CodeMirror 6 (`@mermaid-js/language-service-codemirror`)
 * on the left and the live rendered diagram on the right in a resizable `sl-split-panel`.
 *
 * - Split position is persisted in localStorage (`devExplorer.editor.splitPosition`, default 50).
 * - Typing updates `ctx.text` immediately (keeping `dirty`, Save, and other tabs exact) and asks
 *   the shell to debounce rendering (~250 ms).
 * - During transient syntax errors while editing, the right-hand canvas keeps showing the last
 *   valid SVG slightly dimmed (`data-stale="true"`) while the shell's top banner shows the error.
 * - Save (the button, or Mod-s anywhere while the tab shows) calls `ctx.save()`.
 * - `ctx.goto('editor', { line, column })` bumps `ctx.reveal`; the editor moves the cursor there,
 *   scrolls it into view and takes focus. `position` reads the 1-based cursor.
 *
 * See `./context.ts` for what the shell passes in.
 */
import '@shoelace-style/shoelace/dist/components/split-panel/split-panel.js';
import { completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { lintGutter } from '@codemirror/lint';
import { Compartment, EditorSelection, EditorState, Prec } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { createLanguageService, type LanguageService } from '@mermaid-js/language-service';
import { mermaid } from '@mermaid-js/language-service-codemirror';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { effectiveTheme, isDarkTheme, isSaveKey, readSplit, saveSplit } from '../settings.ts';
import {
  bindOutcome,
  ViewerTabElement,
  type RenderOutcome,
  type ViewerContext,
} from './context.ts';

const SPLIT_KEY = 'devExplorer.editor.splitPosition';
const DEFAULT_SPLIT = 50;

/**
 * v12's palette over the tags the adapter's first-paint highlighters emit. It takes
 * precedence over the adapter's light `defaultHighlightStyle` fallback.
 */
const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: '#7dd3fc' },
  { tag: t.meta, color: '#c4b5fd', fontWeight: '600' },
  { tag: [t.variableName, t.function(t.variableName)], color: '#93c5fd' },
  { tag: t.constant(t.name), color: '#c084fc' },
  { tag: t.string, color: '#86efac' },
  { tag: t.number, color: '#fca5a5' },
  { tag: t.operator, color: '#f59e0b' },
  { tag: t.punctuation, color: '#94a3b8' },
  { tag: t.lineComment, color: '#64748b', fontStyle: 'italic' },
]);

const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      color: 'var(--sl-color-neutral-900)',
      backgroundColor: 'var(--sl-color-neutral-0)',
      fontSize: '13px',
    },
    '.cm-scroller': {
      fontFamily: 'var(--sl-font-mono)',
      lineHeight: '1.55',
    },
    '.cm-content': { caretColor: 'var(--sl-color-primary-500)' },
    '.cm-cursor': { borderLeftColor: 'var(--sl-color-primary-500)' },
    '.cm-gutters': {
      backgroundColor: 'var(--sl-color-neutral-50)',
      color: 'var(--sl-color-neutral-500)',
      border: 'none',
    },
    '.cm-activeLine': { backgroundColor: 'rgb(255 255 255 / 4%)' },
    '.cm-activeLineGutter': { backgroundColor: 'rgb(255 255 255 / 6%)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
      backgroundColor: 'rgb(56 189 248 / 25%)',
    },
    // The adapter's semantic-token colours are for a light editor.
    '.cm-mermaid-node': { color: '#93c5fd' },
    '.cm-mermaid-subgraph': { color: '#c4b5fd' },
    '.cm-mermaid-class': { color: '#fdba74' },
    '.cm-tooltip': {
      color: 'var(--sl-color-neutral-900)',
      backgroundColor: 'var(--sl-color-neutral-100)',
      border: '1px solid var(--sl-color-neutral-300)',
      borderRadius: '6px',
      fontSize: '12px',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      color: 'var(--sl-color-neutral-0)',
      backgroundColor: 'var(--sl-color-primary-600)',
    },
  },
  { dark: true }
);

/** One language service for every Editor tab the page mounts; each editor has its own uri. */
let languageService: LanguageService | undefined;

export type LanguageStatus = 'loading' | 'ready' | 'failed';

export type EditorStatus = 'saved' | 'dirty' | 'saving' | 'conflict' | 'temp';

const STATUS_LABELS: Readonly<Record<EditorStatus, string>> = {
  saved: 'Saved',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  conflict: 'Changed on disk',
  temp: 'Temporary diagram',
};

function contextStatus(ctx: ViewerContext): EditorStatus {
  if (ctx.temp) return 'temp';
  if (ctx.diskChanged) return 'conflict';
  return ctx.dirty ? 'dirty' : 'saved';
}

function previewSvg(
  outcome: RenderOutcome | undefined,
  lastValidSvg: string
): { svg: string; stale: boolean } {
  if (!outcome) return { svg: '', stale: false };
  if (outcome.ok) return { svg: outcome.result.svg, stale: false };
  return { svg: lastValidSvg, stale: Boolean(lastValidSvg) };
}

function isPreviewDark(ctx: ViewerContext | undefined): boolean {
  if (!ctx) return isDarkTheme(effectiveTheme(undefined, ''));
  return isDarkTheme(effectiveTheme(ctx.settings.theme, ctx.text));
}

export class EditorTab extends ViewerTabElement {
  static override properties = {
    ...ViewerTabElement.properties,
    saving: { state: true },
    languageStatus: { state: true },
  };

  static override styles = css`
    :host {
      display: block;
      height: 100%;
      box-sizing: border-box;
      padding: 8px 12px 12px;
    }
    sl-split-panel {
      height: 100%;
      --min: 200px;
      --max: calc(100% - 200px);
    }
    sl-split-panel::part(start),
    sl-split-panel::part(end) {
      min-height: 0;
      overflow: hidden;
    }
    .editor-pane {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      box-sizing: border-box;
      padding-right: 8px;
      gap: 8px;
    }
    .preview-pane {
      height: 100%;
      min-height: 0;
      box-sizing: border-box;
      padding-left: 8px;
    }
    .toolbar {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--sl-color-neutral-600);
    }
    .status::before {
      content: '';
      display: inline-block;
      width: 8px;
      height: 8px;
      margin-right: 6px;
      border-radius: 50%;
      background: var(--sl-color-success-500);
    }
    .status[data-status='dirty']::before,
    .status[data-status='saving']::before {
      background: var(--sl-color-warning-500);
    }
    .status[data-status='conflict']::before {
      background: var(--sl-color-danger-500);
    }
    .status[data-status='temp']::before {
      background: var(--sl-color-primary-500);
    }
    .spacer {
      flex: 1;
    }
    .conflict {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 10px;
      border-radius: 6px;
      font-size: 12px;
      color: var(--sl-color-warning-900);
      background: var(--sl-color-warning-100);
      border: 1px solid var(--sl-color-warning-300);
    }
    .mount {
      flex: 1;
      min-height: 0;
      border: 1px solid var(--sl-color-neutral-200);
      border-radius: 8px;
      overflow: hidden;
    }
    .canvas {
      height: 100%;
      box-sizing: border-box;
      padding: 12px;
      border-radius: 10px;
      background: #fff;
      overflow: auto;
      transition: opacity 0.15s ease;
    }
    .canvas.dark {
      background: #0b1020;
    }
    .canvas.stale {
      opacity: 0.45;
    }
    .canvas > svg {
      max-width: 100%;
      height: auto;
    }
  `;

  declare saving: boolean;
  declare languageStatus: LanguageStatus;

  #view: EditorView | undefined;
  readonly #language = new Compartment();
  /** Set while the editor is being given the shell's text, so it isn't echoed back. */
  #syncing = false;
  #revealSeq = 0;
  #pendingReveal: { line: number; column: number } | undefined;
  #split = readSplit(SPLIT_KEY, DEFAULT_SPLIT);
  #lastFile: string | undefined;
  #lastTemp: boolean | undefined;
  #lastValidSvg = '';

  constructor() {
    super();
    this.saving = false;
    this.languageStatus = 'loading';
  }

  /** The cursor, 1-based; `undefined` before the editor mounts. */
  get position(): { line: number; column: number } | undefined {
    const state = this.#view?.state;
    if (!state) return undefined;
    const head = state.selection.main.head;
    const line = state.doc.lineAt(head);
    return { line: line.number, column: head - line.from + 1 };
  }

  get #status(): EditorStatus {
    if (this.saving) return 'saving';
    return this.ctx ? contextStatus(this.ctx) : 'saved';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('keydown', this.#onDocumentKeyDown);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this.#onDocumentKeyDown);
    this.#view?.destroy();
    this.#view = undefined;
  }

  /** Mod-s while the tab shows but the editor isn't focused (the editor's keymap handles it there). */
  readonly #onDocumentKeyDown = (e: KeyboardEvent): void => {
    if (!this.active || e.defaultPrevented || !isSaveKey(e)) return;
    e.preventDefault();
    void this.#save();
  };

  async #save(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.saving) return;
    this.saving = true;
    try {
      await ctx.save();
    } finally {
      this.saving = false;
    }
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('ctx') && this.ctx) this.#syncOutcome(this.ctx);
  }

  #isSameDocument(ctx: ViewerContext): boolean {
    return ctx.file === this.#lastFile && ctx.temp === this.#lastTemp;
  }

  #syncOutcome(ctx: ViewerContext): void {
    if (!this.#isSameDocument(ctx)) {
      this.#lastFile = ctx.file;
      this.#lastTemp = ctx.temp;
      this.#lastValidSvg = '';
    }
    if (ctx.outcome?.ok) this.#lastValidSvg = ctx.outcome.result.svg;
  }

  protected override firstUpdated(): void {
    const parent = this.renderRoot.querySelector<HTMLElement>('.mount');
    if (!parent) return;
    this.#view = new EditorView({
      parent,
      root: this.renderRoot as ShadowRoot,
      doc: this.ctx?.text ?? '',
      extensions: [
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-s',
              preventDefault: true,
              run: () => {
                void this.#save();
                return true;
              },
            },
          ])
        ),
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        EditorState.allowMultipleSelections.of(true),
        highlightActiveLine(),
        foldGutter(),
        lintGutter(),
        this.#language.of([]),
        syntaxHighlighting(highlightStyle),
        keymap.of([...defaultKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap]),
        EditorView.lineWrapping,
        editorTheme,
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !this.#syncing) {
            void this.ctx?.setText(update.state.doc.toString(), { debounce: true });
          }
        }),
      ],
    });
    void this.#attachLanguage();
  }

  /** Waits for the service's facets (no top-level await: see the adapter's README). */
  async #attachLanguage(): Promise<void> {
    try {
      const extension = await mermaid({ service: (languageService ??= createLanguageService()) });
      if (!this.#view) return;
      this.#view.dispatch({ effects: this.#language.reconfigure(extension) });
      this.languageStatus = 'ready';
    } catch (error) {
      console.error('[dev] the Mermaid language service failed to load', error);
      this.languageStatus = 'failed';
    }
  }

  protected override updated(changed: PropertyValues<this>): void {
    const before = changed.get('ctx');
    if (changed.has('ctx') && this.ctx) this.#onContext(this.ctx);
    this.#syncActive(changed);
    this.#flushReveal();
    bindOutcome(this.renderRoot, this.ctx, before);
  }

  #syncActive(changed: PropertyValues<this>): void {
    if (changed.has('active') && this.active) this.#view?.requestMeasure();
  }

  #flushReveal(): void {
    if (!this.active || !this.#pendingReveal) return;
    const at = this.#pendingReveal;
    this.#pendingReveal = undefined;
    // The panel has just become visible: let it lay out before scrolling.
    requestAnimationFrame(() => this.#reveal(at));
  }

  #onContext(ctx: ViewerContext): void {
    this.#syncDoc(ctx.text);
    this.#queueReveal(ctx.reveal);
  }

  #syncDoc(text: string): void {
    const view = this.#view;
    if (!view || view.state.doc.toString() === text) return;
    const anchor = Math.min(view.state.selection.main.head, text.length);
    this.#syncing = true;
    try {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor },
      });
    } finally {
      this.#syncing = false;
    }
  }

  #queueReveal(reveal: ViewerContext['reveal']): void {
    if (!reveal || reveal.seq === this.#revealSeq) return;
    this.#revealSeq = reveal.seq;
    this.#pendingReveal = { line: reveal.line, column: reveal.column };
  }

  #reveal({ line, column }: { line: number; column: number }): void {
    const view = this.#view;
    if (!view) return;
    const doc = view.state.doc;
    const target = doc.line(Math.min(Math.max(1, Math.trunc(line) || 1), doc.lines));
    const offset = Math.min(Math.max(1, Math.trunc(column) || 1) - 1, target.length);
    const pos = target.from + offset;
    view.dispatch({
      selection: EditorSelection.cursor(pos),
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    view.focus();
  }

  #onSplitReposition(e: Event): void {
    const pos = (e.target as HTMLElement & { position: number }).position;
    if (pos === this.#split) return;
    this.#split = pos;
    saveSplit(SPLIT_KEY, pos);
  }

  #renderResetButton(ctx: ViewerContext | undefined) {
    if (!ctx?.temp) return nothing;
    return html`<sl-button
      size="small"
      data-action="reset"
      title="Reset temporary diagram to starter code"
      @click=${() => void ctx.resetTemp()}
    >
      <sl-icon slot="prefix" name="arrow-counterclockwise"></sl-icon>
      Reset
    </sl-button>`;
  }

  #saveDisabled(ctx: ViewerContext | undefined, status: EditorStatus): boolean {
    if (!ctx || this.saving) return true;
    return !ctx.temp && status === 'saved';
  }

  #renderToolbar(ctx: ViewerContext | undefined) {
    const status = this.#status;
    return html`<div class="toolbar">
      <span class="status" data-status=${status}>${STATUS_LABELS[status]}</span>
      <span class="spacer"></span>
      ${this.#renderResetButton(ctx)}
      <sl-button
        size="small"
        data-action="save"
        title="Save to disk (Mod-s)"
        ?disabled=${this.#saveDisabled(ctx, status)}
        @click=${() => void this.#save()}
      >
        <sl-icon slot="prefix" name="floppy"></sl-icon>
        Save
      </sl-button>
    </div>`;
  }

  #renderConflict(ctx: ViewerContext | undefined) {
    if (!ctx?.diskChanged) return nothing;
    return html`<div class="conflict" role="alert">
      The file changed on disk while you had unsaved edits. Save overwrites it; Revert loads the
      disk version.
      <sl-button size="small" @click=${() => void ctx.revert()}>Revert</sl-button>
    </div>`;
  }

  #previewState(ctx: ViewerContext | undefined): { svg: string; stale: boolean; dark: boolean } {
    const outcome = ctx ? ctx.outcome : undefined;
    const { svg, stale } = previewSvg(outcome, this.#lastValidSvg);
    return { svg, stale, dark: isPreviewDark(ctx) };
  }

  #renderPreview(ctx: ViewerContext | undefined) {
    const { svg, stale, dark } = this.#previewState(ctx);
    const cls = ['canvas', dark ? 'dark' : '', stale ? 'stale' : ''].filter(Boolean).join(' ');
    return html`<div slot="end" class="preview-pane">
      <div class=${cls} data-stale=${String(stale)} .innerHTML=${svg}></div>
    </div>`;
  }

  override render(): TemplateResult {
    const ctx = this.ctx;
    return html`<sl-split-panel
      position=${this.#split}
      @sl-reposition=${(e: Event) => this.#onSplitReposition(e)}
    >
      <div slot="start" class="editor-pane">
        ${this.#renderToolbar(ctx)} ${this.#renderConflict(ctx)}
        <div class="mount" data-language=${this.languageStatus}></div>
      </div>
      ${this.#renderPreview(ctx)}
    </sl-split-panel>`;
  }
}

customElements.define('dev-tab-editor', EditorTab);
