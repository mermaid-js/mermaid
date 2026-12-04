import { describe, expect, it, vi } from 'vitest';

// `dompurify`'s default export in a runtime without a DOM is a bare factory: `isSupported` is
// false and `addHook`/`sanitize` are missing entirely, because `createDOMPurify` returns before
// attaching them when it finds no `window`. That is what `mermaid.parse()` hits in Node.js, where
// hook setup threw "DOMPurify.addHook is not a function" (#6531). The shape below mirrors the
// real export so these specs run in any test environment.
vi.mock('dompurify', () => {
  const DOMPurify = Object.assign(() => undefined, {
    isSupported: false,
    removed: [] as unknown[],
    version: 'mocked',
  });
  return { default: DOMPurify };
});

import DOMPurify from 'dompurify';
import { removeScript, sanitizeText } from './common.js';

describe('sanitizing when DOMPurify cannot run (no DOM, e.g. Node.js)', () => {
  it('tests a DOMPurify without addHook/sanitize, as in Node.js', () => {
    // Guard the mock's fidelity: these are the pieces whose absence used to crash parsing.
    const purify = DOMPurify as unknown as Record<string, unknown>;
    expect(purify.isSupported).toBe(false);
    expect(purify.addHook).toBeUndefined();
    expect(purify.sanitize).toBeUndefined();
  });

  it('removeScript does not throw and escapes the markup', () => {
    expect(removeScript('<script>alert(1)</script>flowchart')).toEqual(
      '&lt;script&gt;alert(1)&lt;/script&gt;flowchart'
    );
  });

  it('sanitizeText does not throw and escapes the markup at the strict security level', () => {
    expect(
      sanitizeText('<b>flow</b>chart', {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
      })
    ).toEqual('&lt;b&gt;flow&lt;/b&gt;chart');
  });

  it('sanitizeText does not throw with a custom dompurifyConfig', () => {
    expect(
      sanitizeText('<b>flow</b>chart', {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
        dompurifyConfig: { FORBID_TAGS: ['b'] },
      })
    ).toEqual('&lt;b&gt;flow&lt;/b&gt;chart');
  });

  it('sanitizeText escapes markup at the loose security level too', () => {
    // `loose` keeps HTML where a DOM exists, but without one there is no DOMPurify to strip the
    // dangerous parts, so the markup is escaped instead of being returned unsanitized.
    expect(sanitizeText('<b>flow</b>chart', { securityLevel: 'loose' })).toEqual(
      '&lt;b&gt;flow&lt;/b&gt;chart'
    );
  });

  it('sanitizeText keeps empty text as-is', () => {
    expect(sanitizeText('', { securityLevel: 'strict' })).toEqual('');
  });

  it('escapes markup while preserving line breaks', () => {
    // DOMPurify keeps `<br>` when it sanitizes; the escaping fallback must too, or labels that
    // rely on explicit breaks collapse onto one line.
    expect(removeScript('first<br/>second')).toEqual('first<br/>second');
    expect(
      sanitizeText('first<br>second', {
        securityLevel: 'strict',
        flowchart: { htmlLabels: true },
      })
    ).toEqual('first<br/>second');
  });

  it('warns once that sanitization is falling back to escaping', async () => {
    // The warn-once flag is module state already consumed by the specs above, so import fresh
    // copies of the module and its logger (the dompurify mock applies to them too) to observe
    // the first calls.
    vi.resetModules();
    const [{ removeScript: freshRemoveScript }, { log: freshLog }] = await Promise.all([
      import('./common.js'),
      import('../../logger.js'),
    ]);
    const warn = vi.spyOn(freshLog, 'warn').mockImplementation(() => undefined);
    try {
      freshRemoveScript('<script>alert(1)</script>');
      freshRemoveScript('<script>alert(2)</script>');
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});
