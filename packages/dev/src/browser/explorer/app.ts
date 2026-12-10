/**
 * The Dev Explorer page script (`/build/explorer.js`, loaded by `www/dev/index.html`; v12
 * `explorer-app.ts`). `dev-explorer-app` switches between the folder view and the viewer and
 * keeps `?path=<dir>&file=<file>` in the URL (pushState, so back/forward work; popstate
 * restores). It listens on `/events` and hands each message to the open view.
 */
import { LitElement, html, type TemplateResult } from 'lit';
import { setBasePath } from '@shoelace-style/shoelace/dist/utilities/base-path.js';
import '@shoelace-style/shoelace/dist/components/breadcrumb/breadcrumb.js';
import '@shoelace-style/shoelace/dist/components/breadcrumb-item/breadcrumb-item.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/button-group/button-group.js';
import '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/option/option.js';
import '@shoelace-style/shoelace/dist/components/select/select.js';
import '@shoelace-style/shoelace/dist/components/tab/tab.js';
import '@shoelace-style/shoelace/dist/components/tab-group/tab-group.js';
import '@shoelace-style/shoelace/dist/components/tab-panel/tab-panel.js';
import { parentDir } from './api.ts';
import './file-explorer.ts';
import { isTempUrl } from './settings.ts';
import type { ServerEvent } from './viewer.ts';
import './viewer.ts';

function urlState(): { dir: string; file: string; temp: boolean } {
  const params = new URL(window.location.href).searchParams;
  const dir = params.get('path') ?? '';
  const file = params.get('file') ?? '';
  return { dir, file, temp: isTempUrl(params) };
}

/** Sets `path`, `file` and `temp`, keeping other params (settings, tab, …) unless `clearTab`. */
function pushUrlState({
  dir,
  file,
  temp,
  clearTab = false,
}: {
  dir: string;
  file: string;
  temp: boolean;
  clearTab?: boolean;
}): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('path');
  url.searchParams.delete('file');
  url.searchParams.delete('temp');
  if (clearTab) url.searchParams.delete('tab');
  if (dir) url.searchParams.set('path', dir);
  if (file) url.searchParams.set('file', file);
  else if (temp) url.searchParams.set('temp', '1');
  if (url.href !== window.location.href) history.pushState(null, '', url);
}

export class DevExplorerApp extends LitElement {
  static override properties = {
    dir: { state: true },
    file: { state: true },
    temp: { state: true },
    event: { state: true },
  };

  declare dir: string;
  declare file: string;
  declare temp: boolean;
  declare event: ServerEvent;

  #events?: EventSource;
  #retry?: ReturnType<typeof setTimeout>;

  constructor() {
    super();
    const { dir, file, temp } = urlState();
    this.dir = dir;
    this.file = file;
    this.temp = temp;
    this.event = { seq: 0, time: 0, paths: [] };
    setBasePath('/dev/vendor/shoelace');
  }

  override createRenderRoot(): this {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#connect();
    window.addEventListener('popstate', this.#onPopState);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#events?.close();
    clearTimeout(this.#retry);
    window.removeEventListener('popstate', this.#onPopState);
  }

  /** `/events`, reconnecting after a second; `<html data-dev-events="connected">` while open. */
  #connect(): void {
    const events = new EventSource('/events');
    this.#events = events;
    events.onopen = () => {
      document.documentElement.dataset.devEvents = 'connected';
    };
    events.onmessage = (e: MessageEvent<string>) => {
      const data = JSON.parse(e.data) as { time: number; paths?: string[] };
      this.event = { seq: this.event.seq + 1, time: data.time, paths: data.paths ?? [] };
    };
    events.onerror = () => {
      delete document.documentElement.dataset.devEvents;
      events.close();
      this.#retry = setTimeout(() => this.#connect(), 1000);
    };
  }

  readonly #onPopState = (): void => {
    const { dir, file, temp } = urlState();
    this.dir = dir;
    this.file = file;
    this.temp = temp;
  };

  #goToDir(dir: string): void {
    this.dir = dir;
    this.file = '';
    this.temp = false;
    pushUrlState({ dir, file: '', temp: false });
  }

  #openFile(file: string): void {
    this.dir = parentDir(file);
    this.file = file;
    this.temp = false;
    pushUrlState({ dir: this.dir, file, temp: false });
  }

  #openTemp(): void {
    this.file = '';
    this.temp = true;
    pushUrlState({ dir: this.dir, file: '', temp: true, clearTab: true });
  }

  override render(): TemplateResult {
    return html`
      <div class="app">
        ${this.file || this.temp
          ? html`<dev-diagram-viewer
              .filePath=${this.file}
              .temp=${this.temp}
              .originDir=${this.dir}
              .event=${this.event}
              @open-file=${(e: CustomEvent<{ path: string }>) => this.#openFile(e.detail.path)}
              @saved-file=${(e: CustomEvent<{ path: string }>) => this.#openFile(e.detail.path)}
              @back=${() => this.#goToDir(this.dir)}
            ></dev-diagram-viewer>`
          : html`<dev-file-explorer
              .path=${this.dir}
              .refresh=${this.event.seq}
              @navigate=${(e: CustomEvent<{ path: string }>) => this.#goToDir(e.detail.path)}
              @open-file=${(e: CustomEvent<{ path: string }>) => this.#openFile(e.detail.path)}
              @open-temp=${() => this.#openTemp()}
            ></dev-file-explorer>`}
      </div>
    `;
  }
}

customElements.define('dev-explorer-app', DevExplorerApp);
