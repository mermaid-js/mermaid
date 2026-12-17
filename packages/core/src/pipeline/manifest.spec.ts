import { describe, expect, it } from 'vitest';
import { readManifest } from './manifest.ts';

describe('readManifest', () => {
  it('rejects non-objects, bad plugin kinds, and invalid ids', () => {
    expect(() => readManifest(null)).toThrow(/expected an object/);
    expect(() => readManifest([])).toThrow(/expected an object/);
    expect(() => readManifest('x')).toThrow(/expected an object/);
    expect(() => readManifest({ plugin: 'diagram', id: '1bad' })).toThrow(/"id"/);
    expect(() => readManifest({ plugin: 'unknown', id: 'ok' })).toThrow(/"plugin"/);
    expect(() => readManifest({ plugin: 'diagram', id: 'ok', entry: '' })).toThrow(/"entry"/);
  });

  it('reads diagram manifests and validates formats and ascii entry', () => {
    expect(readManifest({ plugin: 'diagram', id: 'flow', extra: 1 })).toEqual({
      plugin: 'diagram',
      id: 'flow',
      formats: ['svg'],
    });
    expect(
      readManifest({
        plugin: 'diagram',
        id: 'flow',
        formats: ['svg', 'ascii', 'svg'],
        detector: './det.js',
        entry: './entry.js',
        export: 'flow',
        ascii: './ascii.js',
      })
    ).toEqual({
      plugin: 'diagram',
      id: 'flow',
      formats: ['svg', 'ascii'],
      detector: './det.js',
      entry: './entry.js',
      export: 'flow',
      ascii: './ascii.js',
    });
    expect(() => readManifest({ plugin: 'diagram', id: 'flow', formats: [] })).toThrow(/"formats"/);
    expect(() => readManifest({ plugin: 'diagram', id: 'flow', formats: 'svg' })).toThrow(
      /"formats"/
    );
    expect(() => readManifest({ plugin: 'diagram', id: 'flow', formats: ['pdf'] })).toThrow(
      /unknown format/
    );
    expect(() => readManifest({ plugin: 'diagram', id: 'flow', formats: [1] })).toThrow(
      /unknown format/
    );
    expect(() =>
      readManifest({ plugin: 'diagram', id: 'flow', formats: ['svg'], ascii: './a.js' })
    ).toThrow(/ascii/);
  });

  it('reads extension manifests and rejects diagram-only fields', () => {
    expect(
      readManifest({ plugin: 'extension', id: 'icons', entry: './i.js', export: 'icons' })
    ).toEqual({
      plugin: 'extension',
      id: 'icons',
      entry: './i.js',
      export: 'icons',
    });
    expect(() => readManifest({ plugin: 'extension', id: 'icons', detector: './d.js' })).toThrow(
      /detector/
    );
    expect(() => readManifest({ plugin: 'extension', id: 'icons', formats: ['svg'] })).toThrow(
      /formats/
    );
    expect(() => readManifest({ plugin: 'extension', id: 'icons', ascii: './a.js' })).toThrow(
      /ascii/
    );
  });

  it('reads layout manifests and validates names, entry, forbidden fields, and supports', () => {
    expect(
      readManifest({
        plugin: 'layout',
        id: 'elk-pkg',
        names: ['elk', 'elk.stress', 'elk'],
        entry: './elk.js',
        export: 'elk',
        config: './cfg.js',
        supports: ['pin', 'future-feature', 'pin'],
      })
    ).toEqual({
      plugin: 'layout',
      id: 'elk-pkg',
      names: ['elk', 'elk.stress'],
      entry: './elk.js',
      export: 'elk',
      config: './cfg.js',
      supports: ['pin'],
    });
    expect(readManifest({ plugin: 'layout', names: ['elk'], entry: './elk.js' })).toEqual({
      plugin: 'layout',
      names: ['elk'],
      entry: './elk.js',
    });
    expect(() =>
      readManifest({ plugin: 'layout', id: '1bad', names: ['elk'], entry: './e.js' })
    ).toThrow(/"id"/);
    expect(() => readManifest({ plugin: 'layout', names: [], entry: './e.js' })).toThrow(/"names"/);
    expect(() => readManifest({ plugin: 'layout', names: ['1bad'], entry: './e.js' })).toThrow(
      /not a name/
    );
    expect(() => readManifest({ plugin: 'layout', names: ['layered'], entry: './e.js' })).toThrow(
      /built in/
    );
    expect(() => readManifest({ plugin: 'layout', names: ['dagre'], entry: './e.js' })).toThrow(
      /built in/
    );
    expect(() => readManifest({ plugin: 'layout', names: ['elk'] })).toThrow(/"entry"/);
    expect(() =>
      readManifest({ plugin: 'layout', names: ['elk'], entry: './e.js', detector: './d.js' })
    ).toThrow(/"detector"/);
    expect(() =>
      readManifest({ plugin: 'layout', names: ['elk'], entry: './e.js', formats: ['svg'] })
    ).toThrow(/"formats"/);
    expect(() =>
      readManifest({ plugin: 'layout', names: ['elk'], entry: './e.js', ascii: './a.js' })
    ).toThrow(/"ascii"/);
    expect(() =>
      readManifest({ plugin: 'layout', names: ['elk'], entry: './e.js', supports: 'pin' })
    ).toThrow(/"supports"/);
    expect(() =>
      readManifest({ plugin: 'layout', names: ['elk'], entry: './e.js', supports: [1] })
    ).toThrow(/"supports"/);
  });
});
