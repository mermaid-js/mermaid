/**
 * Pure path normalization and default-folder logic for `<dev-save-dialog>`. Kept DOM-free so it
 * can be unit-tested directly in Node.
 */

export type PathResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: string };

/** Validates and normalizes an optional relative subfolder path (`''` when empty). */
export function normalizeSubfolder(raw: string): PathResult {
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
export function normalizeFilename(raw: string): PathResult {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: 'Enter a file name.' };
  if (/[/\\]/.test(trimmed)) return { ok: false, error: 'File name cannot contain slashes.' };
  if (trimmed === '.' || trimmed === '..') return { ok: false, error: 'Enter a valid file name.' };
  return {
    ok: true,
    value: trimmed.toLowerCase().endsWith('.mmd') ? trimmed : `${trimmed}.mmd`,
  };
}

/** Validates subfolder and filename and joins them onto `folder`. */
export function resolveSavePath(folder: string, subfolder: string, fileName: string): PathResult {
  const sub = normalizeSubfolder(subfolder);
  if (!sub.ok) return sub;
  const name = normalizeFilename(fileName);
  if (!name.ok) return name;
  return { ok: true, value: [folder, sub.value, name.value].filter(Boolean).join('/') };
}

/** Picks the initial folder for the Save dialog: origin folder, else `dev-diagrams`, else first. */
export function defaultFolder(originDir: string, folders: readonly string[]): string {
  if (originDir && folders.includes(originDir)) return originDir;
  if (folders.includes('dev-diagrams')) return 'dev-diagrams';
  return folders[0] ?? '';
}
