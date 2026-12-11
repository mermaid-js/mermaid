import { describe, expect, it } from 'vitest';
import {
  defaultFolder,
  normalizeFilename,
  normalizeSubfolder,
  resolveSavePath,
} from './save-path.ts';

describe('normalizeSubfolder', () => {
  it('returns empty string for blank or slash-only inputs', () => {
    expect(normalizeSubfolder('')).toEqual({ ok: true, value: '' });
    expect(normalizeSubfolder('   ')).toEqual({ ok: true, value: '' });
    expect(normalizeSubfolder('///')).toEqual({ ok: true, value: '' });
  });

  it('normalizes leading, trailing, and repeated slashes', () => {
    expect(normalizeSubfolder('/scratch//notes/')).toEqual({ ok: true, value: 'scratch/notes' });
  });

  it('rejects backslashes, NUL bytes, and dot traversal segments', () => {
    expect(normalizeSubfolder('a\\b').ok).toBe(false);
    expect(normalizeSubfolder('a\0b').ok).toBe(false);
    expect(normalizeSubfolder('a/../b').ok).toBe(false);
    expect(normalizeSubfolder('.').ok).toBe(false);
  });
});

describe('normalizeFilename', () => {
  it('appends .mmd when missing and preserves existing .mmd suffix', () => {
    expect(normalizeFilename('my-diagram')).toEqual({ ok: true, value: 'my-diagram.mmd' });
    expect(normalizeFilename('my-diagram.mmd')).toEqual({ ok: true, value: 'my-diagram.mmd' });
    expect(normalizeFilename('UPPER.MMD')).toEqual({ ok: true, value: 'UPPER.MMD' });
  });

  it('rejects empty names, slashes, and dot names', () => {
    expect(normalizeFilename('   ').ok).toBe(false);
    expect(normalizeFilename('a/b').ok).toBe(false);
    expect(normalizeFilename('a\\b').ok).toBe(false);
    expect(normalizeFilename('.').ok).toBe(false);
    expect(normalizeFilename('..').ok).toBe(false);
  });
});

describe('defaultFolder', () => {
  it('prefers the origin folder when present, else dev-diagrams, else the first folder', () => {
    expect(defaultFolder('other/sub', ['dev-diagrams', 'other/sub'])).toBe('other/sub');
    expect(defaultFolder('missing', ['e2e', 'dev-diagrams'])).toBe('dev-diagrams');
    expect(defaultFolder('', ['custom', 'e2e'])).toBe('custom');
    expect(defaultFolder('', [])).toBe('');
  });
});

describe('resolveSavePath', () => {
  it('joins folder, normalized subfolder, and normalized filename', () => {
    expect(resolveSavePath('dev-diagrams', '/scratch//sub/', 'demo')).toEqual({
      ok: true,
      value: 'dev-diagrams/scratch/sub/demo.mmd',
    });
    expect(resolveSavePath('', '', 'root-file.mmd')).toEqual({
      ok: true,
      value: 'root-file.mmd',
    });
  });

  it('surfaces subfolder or filename validation errors', () => {
    expect(resolveSavePath('dev-diagrams', '../bad', 'demo').ok).toBe(false);
    expect(resolveSavePath('dev-diagrams', '', '   ').ok).toBe(false);
  });
});
