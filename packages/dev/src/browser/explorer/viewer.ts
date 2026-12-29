/**
 * `dev-diagram-viewer`, the shell around the tabs (v12 `diagram-viewer.ts`): Back, Prev/Next
 * with an n/N counter and ←/→, the theme and layout selectors, the error banner, the
 * "rendering…" indicator and the tab group. It owns the open file's text and renders it; the
 * tabs (`./tabs/*.ts`) get a `ViewerContext` (`./tabs/context.ts`) and act through it.
 *
 * Inputs: `filePath` (root-relative) and `event` (the last `/events` message, from the app).
 * It emits `open-file` (`detail.path`) and `back`.
 */
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { eventPathToFile, listFiles, parentDir, readFile, saveFile } from './api.ts';
import { waitForFonts } from '../fonts.ts';
import { loadMermaid, renderAscii, renderText, type RenderOutcome } from './render.ts';
import {
  HTML_LABELS_OPTIONS,
  VIEWER_TABS,
  arrowAction,
  imageLabelsHelp,
  isSaveKey,
  isTempUrl,
  isViewerTab,
  loadSettings,
  readStorage,
  readUrlParam,
  saveSettings,
  setUrlParams,
  writeStorage,
  type RenderSettings,
  type ViewerTab,
} from './settings.ts';
import './save-dialog.ts';
import { settingSelect } from './setting-select.ts';
import type { ViewerContext } from './tabs/context.ts';
import './tabs/diagram.ts';
import './tabs/editor.ts';
import './tabs/profile.ts';
import './tabs/compare.ts';
import './tabs/ascii.ts';

export interface ServerEvent {
  readonly seq: number;
  readonly time: number;
  readonly paths: readonly string[];
}

/** Changes to these reload the explorer page itself (its script and static files). */
const EXPLORER_CODE = ['packages/dev/src/browser/explorer/', 'packages/dev/www/dev/'];

/** Debounce delay (ms) for live typing renders from the Editor tab. */
const EDIT_DEBOUNCE_MS = 250;
const TEMP_STORAGE_KEY = 'devExplorer.temp.text';
const TEMP_STARTER = 'flowchart TD\n  A[Start] --> B[End]\n';

const TAB_LABELS: Readonly<Record<ViewerTab, { label: string; icon: string }>> = {
  diagram: { label: 'Diagram', icon: 'diagram-3' },
  editor: { label: 'Editor', icon: 'code-square' },
  profile: { label: 'Profile', icon: 'speedometer2' },
  compare: { label: 'Compare', icon: 'layout-split' },
  ascii: { label: 'ASCII', icon: 'type' },
};

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class DevDiagramViewer extends LitElement {
  static override properties = {
    filePath: { type: String },
    temp: { type: Boolean },
    originDir: { type: String },
    event: { attribute: false },
    themes: { state: true },
    layouts: { state: true },
    settings: { state: true },
    root: { state: true },
    source: { state: true },
    text: { state: true },
    outcome: { state: true },
    rendering: { state: true },
    loadError: { state: true },
    notice: { state: true },
    diskChanged: { state: true },
    siblings: { state: true },
    tab: { state: true },
    build: { state: true },
    reveal: { state: true },
    saveDialogOpen: { state: true },
  };

  declare filePath: string;
  declare temp: boolean;
  declare originDir: string;
  declare event: ServerEvent;
  declare themes: readonly string[];
  declare layouts: readonly string[];
  declare settings: RenderSettings;
  declare root: string | undefined;
  declare source: string;
  declare text: string;
  declare outcome: RenderOutcome | undefined;
  declare rendering: boolean;
  declare loadError: string;
  declare notice: string;
  declare diskChanged: boolean;
  declare siblings: readonly string[];
  declare tab: ViewerTab;
  declare build: number;
  declare reveal: ViewerContext['reveal'];
  declare saveDialogOpen: boolean;

  #renderSeq = 0;
  #loadSeq = 0;
  #renderTimer: ReturnType<typeof setTimeout> | undefined;
  /** Resolves once the dev build has said which themes and layouts it offers. */
  readonly #ready: Promise<void>;

  constructor() {
    super();
    this.filePath = '';
    this.temp = false;
    this.originDir = '';
    this.event = { seq: 0, time: 0, paths: [] };
    this.themes = [];
    this.layouts = [];
    this.settings = {};
    this.root = undefined;
    this.source = '';
    this.text = '';
    this.outcome = undefined;
    this.rendering = false;
    this.loadError = '';
    this.notice = '';
    this.diskChanged = false;
    this.siblings = [];
    const tab = readUrlParam('tab');
    const defaultTab: ViewerTab = isTempUrl() ? 'editor' : 'diagram';
    this.tab = isViewerTab(tab) ? tab : defaultTab;
    this.build = 0;
    this.reveal = undefined;
    this.saveDialogOpen = false;
    this.#ready = Promise.all([loadMermaid(0), waitForFonts().catch(() => undefined)]).then(
      ([{ module }]) => {
        this.themes = module.devThemes;
        this.layouts = module.devLayouts;
        this.settings = loadSettings(this.themes, this.layouts);
      },
      (e: unknown) => {
        this.loadError = `Could not load /mermaid.esm.mjs: ${message(e)}`;
      }
    );
  }

  // Light DOM, so www/dev/styles.css applies. Tabs use their own shadow roots.
  override createRenderRoot(): this {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('keydown', this.#onKeyDown);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.#renderTimer);
    document.removeEventListener('keydown', this.#onKeyDown);
  }

  readonly #onKeyDown = (e: KeyboardEvent): void => {
    if (this.saveDialogOpen) return;
    if (this.temp) {
      this.#onTempKeyDown(e);
      return;
    }
    this.#onArrowKeyDown(e);
  };

  #onTempKeyDown(e: KeyboardEvent): void {
    if (e.defaultPrevented || !isSaveKey(e)) return;
    e.preventDefault();
    this.saveDialogOpen = true;
  }

  #onArrowKeyDown(e: KeyboardEvent): void {
    const action = arrowAction(e);
    if (!action) return;
    e.preventDefault();
    this.#go(action === 'prev' ? -1 : 1);
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (this.#syncSource(changed)) return;
    if (changed.has('event') && this.event.seq > 0) {
      void this.#onServerEvent(this.event);
    }
  }

  #syncSource(changed: PropertyValues<this>): boolean {
    if (changed.has('temp') && this.temp) {
      if (!readUrlParam('tab')) this.#setTab('editor');
      void this.#loadTemp();
      return true;
    }
    if (changed.has('filePath') && this.filePath) {
      void this.#loadFile();
      void this.#loadSiblings();
      return true;
    }
    return false;
  }

  get #dirty(): boolean {
    return !this.temp && this.text !== this.source;
  }

  async #loadTemp(): Promise<void> {
    this.#loadSeq++;
    const saved = readStorage(TEMP_STORAGE_KEY);
    this.source = '';
    this.text = saved ?? TEMP_STARTER;
    this.siblings = [];
    this.diskChanged = false;
    this.notice = '';
    this.loadError = '';
    await this.#render();
  }

  async #loadFile(): Promise<void> {
    const seq = ++this.#loadSeq;
    if (!this.filePath) return;
    try {
      const source = await readFile(this.filePath);
      if (seq !== this.#loadSeq) return;
      this.source = source;
      this.text = source;
      this.diskChanged = false;
      this.notice = '';
      this.loadError = '';
      await this.#render();
    } catch (e) {
      if (seq !== this.#loadSeq) return;
      this.loadError = message(e);
      this.outcome = undefined;
    }
  }

  async #loadSiblings(): Promise<void> {
    try {
      const listing = await listFiles(parentDir(this.filePath));
      this.root = listing.root;
      this.siblings = listing.entries.filter((e) => e.kind === 'file').map((e) => e.path);
    } catch {
      this.siblings = [];
    }
  }

  /** Renders `text` with `settings` into `outcome`; only the latest call lands. */
  async #render(): Promise<void> {
    clearTimeout(this.#renderTimer);
    this.#renderTimer = undefined;
    const seq = ++this.#renderSeq;
    await this.#ready;
    this.rendering = true;
    const outcome = await renderText(this.text, this.settings, this.build);
    if (seq !== this.#renderSeq) return;
    this.outcome = outcome;
    this.rendering = false;
  }

  #scheduleRender(): Promise<void> {
    clearTimeout(this.#renderTimer);
    return new Promise((resolve) => {
      this.#renderTimer = setTimeout(() => {
        this.#renderTimer = undefined;
        void this.#render().then(resolve);
      }, EDIT_DEBOUNCE_MS);
    });
  }

  #handleExplorerCodeChange(): void {
    if (this.#dirty) this.notice = 'The explorer changed: save, then reload the page.';
    else location.reload();
  }

  #mapEventFiles(paths: readonly string[]): (string | undefined)[] {
    const root = this.root;
    return root === undefined ? [] : paths.map((p) => eventPathToFile(root, p));
  }

  #maybeReloadSiblings(changedFiles: readonly string[]): void {
    const dir = parentDir(this.filePath);
    if (!this.temp && changedFiles.some((f) => parentDir(f) === dir)) {
      void this.#loadSiblings();
    }
  }

  async #handleActiveFileChanged(sources: boolean): Promise<void> {
    if (!this.#dirty) {
      await this.#loadFile();
      return;
    }
    this.diskChanged = true;
    this.notice = 'The file changed on disk; saving overwrites it, Revert discards your edits.';
    if (sources) await this.#render();
  }

  async #applyServerChange(changedFiles: readonly string[], sources: boolean): Promise<void> {
    if (!this.temp && changedFiles.includes(this.filePath)) {
      await this.#handleActiveFileChanged(sources);
      return;
    }
    if (sources) await this.#render();
  }

  async #onServerEvent({ time, paths }: ServerEvent): Promise<void> {
    if (paths.some((p) => EXPLORER_CODE.some((prefix) => p.startsWith(prefix)))) {
      this.#handleExplorerCodeChange();
      return;
    }
    const files = this.#mapEventFiles(paths);
    const changedFiles = files.filter((f): f is string => f !== undefined);
    this.#maybeReloadSiblings(changedFiles);
    // Anything but a fixture is a source change: the dev build was rebuilt.
    const sources = paths.length === 0 || files.includes(undefined);
    if (sources) this.build = time;
    await this.#applyServerChange(changedFiles, sources);
  }

  #setSettings(next: RenderSettings): void {
    this.settings = next;
    saveSettings(next);
    void this.#render();
  }

  #setTab(tab: ViewerTab): void {
    if (tab === this.tab) return;
    this.tab = tab;
    setUrlParams({ tab: tab === 'diagram' ? null : tab });
    if (this.#renderTimer !== undefined) void this.#render();
  }

  get #index(): number {
    return this.siblings.indexOf(this.filePath);
  }

  #confirmDiscard(): boolean {
    return !this.#dirty || window.confirm('Discard unsaved changes?');
  }

  #go(delta: number): void {
    const i = this.#index;
    const target = i === -1 ? undefined : this.siblings[i + delta];
    if (!target || !this.#confirmDiscard()) return;
    this.dispatchEvent(
      new CustomEvent('open-file', { detail: { path: target }, bubbles: true, composed: true })
    );
  }

  #back(): void {
    if (!this.temp && !this.#confirmDiscard()) return;
    this.dispatchEvent(new CustomEvent('back', { bubbles: true, composed: true }));
  }

  #onTempSaved(path: string): void {
    writeStorage(TEMP_STORAGE_KEY, undefined);
    this.source = this.text;
    this.saveDialogOpen = false;
    this.dispatchEvent(
      new CustomEvent('saved-file', { detail: { path }, bubbles: true, composed: true })
    );
  }

  get #context(): ViewerContext {
    return {
      file: this.filePath,
      temp: this.temp,
      source: this.source,
      text: this.text,
      dirty: this.#dirty,
      diskChanged: this.diskChanged,
      settings: this.settings,
      outcome: this.outcome,
      rendering: this.rendering,
      build: this.build,
      event: this.event,
      reveal: this.reveal,
      render: async (text, settings = this.settings) => {
        await this.#ready;
        return renderText(text, settings, this.build);
      },
      renderAscii: async (text, ascii, settings = this.settings) => {
        await this.#ready;
        return renderAscii(text, settings, ascii, this.build);
      },
      mermaid: () => loadMermaid(this.build),
      siblings: async () =>
        this.temp
          ? []
          : (await listFiles(parentDir(this.filePath))).entries
              .filter((e) => e.kind === 'file')
              .map((e) => e.path),
      read: (path) => readFile(path),
      setText: async (text, options = {}) => {
        if (text === this.text) return;
        this.text = text;
        if (this.temp) writeStorage(TEMP_STORAGE_KEY, text);
        if (options.debounce) await this.#scheduleRender();
        else await this.#render();
      },
      save: async () => {
        if (this.temp) {
          this.saveDialogOpen = true;
          return false;
        }
        const text = this.text;
        try {
          await saveFile(this.filePath, text);
          this.source = text;
          this.diskChanged = false;
          this.notice = '';
          return true;
        } catch (e) {
          this.loadError = `Save failed: ${message(e)}`;
          return false;
        }
      },
      resetTemp: async () => {
        if (!this.temp) return;
        writeStorage(TEMP_STORAGE_KEY, undefined);
        this.text = TEMP_STARTER;
        await this.#render();
      },
      revert: () => (this.temp ? this.#loadTemp() : this.#loadFile()),
      goto: (tab, at) => {
        this.#setTab(tab);
        if (at) this.#revealAt(at);
      },
    };
  }

  #revealAt(at: { readonly line: number; readonly column?: number }): void {
    const seq = (this.reveal ? this.reveal.seq : 0) + 1;
    this.reveal = { seq, line: at.line, column: at.column ?? 1 };
  }

  #select(
    name: 'theme' | 'layout' | 'htmlLabels' | 'imageLabels',
    label: string,
    options: readonly string[]
  ) {
    return html`
      <div class="control">
        <span class="label">${label}</span>
        ${settingSelect({
          setting: name,
          value: this.settings[name],
          helpText: name === 'imageLabels' ? imageLabelsHelp(this.settings) : undefined,
          options,
          onChange: (value) => this.#setSettings({ ...this.settings, [name]: value }),
        })}
      </div>
    `;
  }

  #banner() {
    if (this.loadError) {
      return html`<div class="banner error" role="alert">${this.loadError}</div>`;
    }
    const outcome = this.outcome;
    if (outcome && !outcome.ok) {
      const at = outcome.mermaidError;
      return html`<div class="banner error" role="alert">
        ${at
          ? html`<span class="code">${at.code} ${at.line}:${at.column}</span>`
          : html`<span class="code">error</span>`}${outcome.error.message}
      </div>`;
    }
    return nothing;
  }

  #renderNav(i: number) {
    const noPrev = this.temp || i <= 0;
    const noNext = this.temp || i === -1 || i >= this.siblings.length - 1;
    return html`<sl-button-group label="Diagram navigation">
      <sl-button
        size="small"
        data-nav="prev"
        ?disabled=${noPrev}
        title="Previous diagram in folder (←)"
        @click=${() => this.#go(-1)}
      >
        <sl-icon slot="prefix" name="chevron-left"></sl-icon>
        Prev
      </sl-button>
      <sl-button
        size="small"
        data-nav="next"
        ?disabled=${noNext}
        title="Next diagram in folder (→)"
        @click=${() => this.#go(1)}
      >
        Next
        <sl-icon slot="suffix" name="chevron-right"></sl-icon>
      </sl-button>
    </sl-button-group>`;
  }

  #renderTitle(i: number) {
    const counter =
      !this.temp && i >= 0
        ? html`<span class="subtle counter">(${i + 1}/${this.siblings.length})</span>`
        : nothing;
    return html`<div style="min-width: 0;">
      <div class="title">${this.temp ? 'Temporary diagram' : 'Diagram'} ${counter}</div>
      <div class="path current-file">${this.temp ? 'Unsaved scratchpad' : this.filePath}</div>
    </div>`;
  }

  #renderNotice(ctx: ViewerContext) {
    if (!this.notice) return nothing;
    return html`<div class="banner notice">
      ${this.notice}
      ${this.diskChanged
        ? html`<sl-button size="small" @click=${() => void ctx.revert()}>Revert</sl-button>`
        : nothing}
    </div>`;
  }

  #renderTabs(ctx: ViewerContext) {
    return html`<div class="content">
      <sl-tab-group
        class="viewer-tabs"
        @sl-tab-show=${(e: CustomEvent<{ name: string }>) => {
          if (isViewerTab(e.detail.name)) this.#setTab(e.detail.name);
        }}
      >
        ${VIEWER_TABS.map(
          (tab) => html`
            <sl-tab slot="nav" panel=${tab} ?active=${this.tab === tab}>
              <sl-icon name=${TAB_LABELS[tab].icon}></sl-icon>
              ${TAB_LABELS[tab].label}
            </sl-tab>
          `
        )}
        <sl-tab-panel name="diagram" ?active=${this.tab === 'diagram'}>
          <dev-tab-diagram .ctx=${ctx} .active=${this.tab === 'diagram'}></dev-tab-diagram>
        </sl-tab-panel>
        <sl-tab-panel name="editor" ?active=${this.tab === 'editor'}>
          <dev-tab-editor .ctx=${ctx} .active=${this.tab === 'editor'}></dev-tab-editor>
        </sl-tab-panel>
        <sl-tab-panel name="profile" ?active=${this.tab === 'profile'}>
          <dev-tab-profile .ctx=${ctx} .active=${this.tab === 'profile'}></dev-tab-profile>
        </sl-tab-panel>
        <sl-tab-panel name="compare" ?active=${this.tab === 'compare'}>
          <dev-tab-compare .ctx=${ctx} .active=${this.tab === 'compare'}></dev-tab-compare>
        </sl-tab-panel>
        <sl-tab-panel name="ascii" ?active=${this.tab === 'ascii'}>
          <dev-tab-ascii .ctx=${ctx} .active=${this.tab === 'ascii'}></dev-tab-ascii>
        </sl-tab-panel>
      </sl-tab-group>
    </div>`;
  }

  override render(): TemplateResult {
    const i = this.#index;
    const ctx = this.#context;
    return html`
      <div class="header">
        <sl-button size="small" @click=${() => this.#back()}>
          <sl-icon slot="prefix" name="arrow-left"></sl-icon>
          Back
        </sl-button>
        ${this.#renderNav(i)} ${this.#renderTitle(i)}
        <div class="spacer"></div>
        <div class="viewer-controls">
          ${this.#select('theme', 'Theme', this.themes)}
          ${this.#select('layout', 'Layout', this.layouts)}
          ${this.#select('htmlLabels', 'HTML labels', HTML_LABELS_OPTIONS)}
          ${this.#select('imageLabels', 'Image labels', HTML_LABELS_OPTIONS)}
        </div>
        ${this.rendering ? html`<div class="subtle rendering">rendering…</div>` : nothing}
      </div>
      ${this.#banner()} ${this.#renderNotice(ctx)} ${this.#renderTabs(ctx)}
      <dev-save-dialog
        .open=${this.saveDialogOpen}
        .originDir=${this.originDir}
        .text=${this.text}
        @cancel=${() => (this.saveDialogOpen = false)}
        @saved=${(e: CustomEvent<{ path: string }>) => this.#onTempSaved(e.detail.path)}
      ></dev-save-dialog>
    `;
  }
}

customElements.define('dev-diagram-viewer', DevDiagramViewer);
