/**
 * The dev-build cache behind `loadMermaid`: each build is imported once, and only the current
 * and the previous build stay in memory (a rebuild-heavy session would otherwise keep every
 * build's module and instance). And the ASCII tab's render (#9310): explicit options reach
 * `render`, and a failure, whatever the type, comes back as an outcome.
 */
import { UnsupportedFormatError } from 'mermaid';
import { describe, expect, it, vi } from 'vitest';
import { createBuildCache, renderAsciiWith, type RenderTarget } from './render.ts';

const counting = () => {
  const loads: number[] = [];
  const cache = createBuildCache(async (build: number) => {
    loads.push(build);
    return { build };
  });
  return { loads, cache };
};

describe('createBuildCache', () => {
  it('imports a build once', async () => {
    const { loads, cache } = counting();
    await cache.get(0);
    await cache.get(0);
    expect(loads).toEqual([0]);
  });

  it('keeps only the current and the previous build', async () => {
    const { loads, cache } = counting();
    for (const build of [0, 1, 2]) await cache.get(build);
    await cache.get(1);
    await cache.get(2);
    expect(loads).toEqual([0, 1, 2]);
    expect(cache.builds()).toEqual([1, 2]);
    await cache.get(0);
    expect(loads).toEqual([0, 1, 2, 0]);
  });

  it('forgets a build that failed to load', async () => {
    let fail = true;
    const cache = createBuildCache(async (build: number) => {
      if (fail) throw new Error('boom');
      return { build };
    });
    await expect(cache.get(3)).rejects.toThrow('boom');
    fail = false;
    await expect(cache.get(3)).resolves.toEqual({ build: 3 });
  });
});

describe('renderAsciiWith', () => {
  const stub = (render: (...args: unknown[]) => Promise<unknown>) => {
    const target = { initialize: vi.fn(), render: vi.fn(render) };
    return { target, load: async () => target as unknown as RenderTarget };
  };

  it('renders as text with the explicit ascii options and the shell settings', async () => {
    const result = {
      format: 'ascii',
      text: '┌─┐',
      columns: 3,
      rows: 1,
      diagramType: 'flowchart-v2',
      warnings: [],
    };
    const { target, load } = stub(async () => result);
    const outcome = await renderAsciiWith(
      load,
      'flowchart LR\n  A',
      { theme: 'classic' },
      {
        charset: 'ascii',
        maxWidth: 40,
      }
    );
    expect(outcome).toMatchObject({ ok: true, result, warnings: [] });
    expect(target.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: 'classic' }));
    expect(target.render).toHaveBeenCalledWith(expect.any(String), 'flowchart LR\n  A', {
      format: 'ascii',
      ascii: { charset: 'ascii', maxWidth: 40 },
    });
  });

  it('turns any MermaidError, UnsupportedFormatError included, into a failed outcome', async () => {
    const { load } = stub(async () => {
      throw new UnsupportedFormatError('pie', 'ascii');
    });
    const outcome = await renderAsciiWith(load, 'pie\n  "a": 1', {}, {});
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.mermaidError?.code).toBe('UNSUPPORTED_FORMAT');
    expect(outcome.error.message).toContain('cannot be rendered as ascii');
  });

  it('does not throw when the build fails to load', async () => {
    const outcome = await renderAsciiWith(
      async () => {
        throw new Error('no build');
      },
      'flowchart LR',
      {},
      {}
    );
    expect(outcome).toMatchObject({ ok: false, error: { message: 'no build' } });
    expect(outcome.ok ? undefined : outcome.mermaidError).toBeUndefined();
  });
});
