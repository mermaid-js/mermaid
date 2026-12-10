/**
 * `dev-save-dialog`: modal for saving a temporary diagram to a chosen folder and filename
 * (`POST /dev/api/file`, never overwriting). Emits `saved` (`detail.path`) on success and
 * `cancel` when dismissed.
 */
import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { createFile, listFolders } from './api.ts';

const ROOT_VALUE = '__root__';

/** Validates and normalizes an optional relative subfolder path (`''` when empty). */
function normalizeSubfolder(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.includes('\\') || trimmed.includes('\0')) {
    return { ok: false, error: 'Subfolder cannot contain backslashes.' };
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length === 0) return { ok: true, value: '' };
  if (parts.some((p) => p === '.' || p === '..')) {
    return { ok: false, error: 'Subfolder cannot contain "." or ".." segments.' };
  }
  return { ok: true, value: parts.join('/') };
}

/** Validates a filename and appends `.mmd` when omitted. */
function normalizeFilename(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Enter a file name.' };
  if (/[/\\]/.test(trimmed)) return { ok: false, error: 'File name cannot contain slashes.' };
  if (trimmed === '.' || trimmed === '..') return { ok: false, error: 'Enter a valid file name.' };
  return {
    ok: true,
    value: trimmed.toLowerCase().endsWith('.mmd') ? trimmed : `${trimmed}.mmd`,
  };
}

function defaultFolder(originDir: string, folders: readonly string[]): string {
  if (originDir && folders.includes(originDir)) return originDir;
  if (folders.includes('dev-diagrams')) return 'dev-diagrams';
  return folders[0] ?? '';
}

export class DevSaveDialog extends LitElement {
  static override properties = {
    open: { type: Boolean },
    originDir: { type: String },
    text: { type: String },
    folders: { state: true },
    folder: { state: true },
    subfolder: { state: true },
    fileName: { state: true },
    busy: { state: true },
    error: { state: true },
  };

  declare open: boolean;
  declare originDir: string;
  declare text: string;
  declare folders: readonly string[];
  declare folder: string;
  declare subfolder: string;
  declare fileName: string;
  declare busy: boolean;
  declare error: string;

  #loadSeq = 0;

  constructor() {
    super();
    this.open = false;
    this.originDir = '';
    this.text = '';
    this.folders = [];
    this.folder = '';
    this.subfolder = '';
    this.fileName = '';
    this.busy = false;
    this.error = '';
  }

  // Light DOM so www/dev/styles.css applies.
  override createRenderRoot(): this {
    return this;
  }

  protected override updated(changed: PropertyValues<this>): void {
    if (changed.has('open') && this.open) {
      this.subfolder = '';
      this.fileName = '';
      this.error = '';
      void this.#loadFolders();
    }
  }

  async #loadFolders(): Promise<void> {
    const seq = ++this.#loadSeq;
    try {
      const folders = await listFolders();
      if (seq !== this.#loadSeq) return;
      this.folders = folders;
      this.folder = defaultFolder(this.originDir, folders);
    } catch (e) {
      if (seq !== this.#loadSeq) return;
      this.folders = this.originDir ? [this.originDir] : [];
      this.folder = this.originDir;
      this.error = e instanceof Error ? e.message : String(e);
    }
  }

  get #previewPath(): string {
    const sub = normalizeSubfolder(this.subfolder);
    const name = this.fileName.trim();
    let file = '<name>.mmd';
    if (name) file = name.toLowerCase().endsWith('.mmd') ? name : `${name}.mmd`;
    return [this.folder, sub.ok ? sub.value : '', file].filter(Boolean).join('/');
  }

  #close(): void {
    if (this.busy) return;
    this.dispatchEvent(new CustomEvent('cancel', { bubbles: true, composed: true }));
  }

  async #submit(): Promise<void> {
    const sub = normalizeSubfolder(this.subfolder);
    if (!sub.ok) {
      this.error = sub.error;
      return;
    }
    const name = normalizeFilename(this.fileName);
    if (!name.ok) {
      this.error = name.error;
      return;
    }
    const path = [this.folder, sub.value, name.value].filter(Boolean).join('/');
    this.busy = true;
    this.error = '';
    try {
      const created = await createFile(path, this.text);
      if ('exists' in created) {
        this.error = 'A file with that name already exists.';
        return;
      }
      this.dispatchEvent(
        new CustomEvent('saved', {
          detail: { path: created.path },
          bubbles: true,
          composed: true,
        })
      );
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    } finally {
      this.busy = false;
    }
  }

  override render(): TemplateResult {
    return html`
      <sl-dialog
        label="Save diagram"
        data-role="save-dialog"
        ?open=${this.open}
        @sl-request-close=${(ev: CustomEvent) => {
          if (this.busy) ev.preventDefault();
          else this.#close();
        }}
      >
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <sl-select
            label="Folder"
            data-save="folder"
            hoist
            .value=${this.folder || ROOT_VALUE}
            @sl-change=${(ev: Event) => {
              const value = (ev.target as HTMLSelectElement).value;
              this.folder = value === ROOT_VALUE ? '' : value;
              this.error = '';
            }}
          >
            ${this.folders.length === 0
              ? html`<sl-option value=${ROOT_VALUE}>(root)</sl-option>`
              : this.folders.map((f) => html`<sl-option value=${f}>${f}</sl-option>`)}
          </sl-select>
          <sl-input
            label="New subfolder (optional)"
            data-save="subfolder"
            placeholder="e.g. scratch/experiments"
            .value=${this.subfolder}
            @sl-input=${(ev: Event) => {
              this.subfolder = (ev.target as HTMLInputElement).value;
              this.error = '';
            }}
          ></sl-input>
          <sl-input
            autofocus
            label="File name"
            data-save="filename"
            placeholder="my-diagram"
            .value=${this.fileName}
            help-text=${`Will save to ${this.#previewPath}`}
            @sl-input=${(ev: Event) => {
              this.fileName = (ev.target as HTMLInputElement).value;
              this.error = '';
            }}
            @keydown=${(ev: KeyboardEvent) => {
              if (ev.key === 'Enter') {
                ev.preventDefault();
                void this.#submit();
              }
            }}
          ></sl-input>
          ${this.error
            ? html`<div
                class="empty"
                data-save="error"
                role="alert"
                style="padding: 0; color: var(--sl-color-danger-600);"
              >
                ${this.error}
              </div>`
            : nothing}
        </div>
        <sl-button slot="footer" @click=${() => this.#close()}>Cancel</sl-button>
        <sl-button
          slot="footer"
          variant="primary"
          data-save="submit"
          ?loading=${this.busy}
          @click=${() => void this.#submit()}
          >Save</sl-button
        >
      </sl-dialog>
    `;
  }
}

customElements.define('dev-save-dialog', DevSaveDialog);
