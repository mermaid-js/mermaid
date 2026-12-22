/** Explicit resource preloading (R-API-2). Start requested loads before yielding to the caller. */
import { MermaidError, UnsupportedFormatError } from '@mermaid-js/core';
import { loadTheme, resolveThemeName } from '@mermaid-js/core/theme';
import type { PreloadRequest } from './api-types.ts';
import { loadFontTables } from './draw-context.ts';
import { toMermaidError } from './errors.ts';
import type { Session } from './session.ts';

/** The resources for one type in a `preload` request: plugin, its layout and part, and ascii. */
function loadType(
  k: Session,
  tasks: (Promise<unknown> | undefined)[],
  t: string,
  ascii: boolean | undefined
) {
  const { registry } = k;
  tasks.push(
    registry.load(t).then((p) => {
      if (!p)
        throw new MermaidError('UNSUPPORTED_DIAGRAM', `Diagram type "${t}" is not supported.`);
      // The plugin's own default engine (D284), or the type's (D534), comes with it.
      const layout = registry.layoutOf(t) ?? p.layoutEngine?.default;
      return Promise.all(
        [layout, registry.layoutPart(p, layout!)[0]].map((n) => n && registry.loadLayout(n))
      );
    })
  );
  if (ascii)
    tasks.push(
      registry.loadAscii(t).then((hook) => {
        if (!hook) throw new UnsupportedFormatError(t, 'ascii');
      })
    );
}

/** The theme loads of a `preload` request: `auto` needs its dark spec too. */
function loadThemes(tasks: (Promise<unknown> | undefined)[], names: readonly string[]): void {
  for (const name of names) {
    const choice = resolveThemeName(name);
    tasks.push(loadTheme(choice.name));
    if (choice.dark) tasks.push(loadTheme(choice.dark));
  }
}

export async function preload(k: Session, req: PreloadRequest): Promise<void> {
  const { registry } = k;
  if (k.discovery.pending) await k.discovery.settle();
  const tasks: (Promise<unknown> | undefined)[] = [];
  const ascii = req.formats?.includes('ascii');
  if (ascii) tasks.push(import('./ascii.ts').then((b) => void (k.textBackend = b)));
  for (const t of req.types ?? []) loadType(k, tasks, t, ascii);
  for (const l of req.layouts ?? []) tasks.push(registry.loadLayout(l));
  loadThemes(tasks, req.themes ?? []);
  const extLoads = (req.extensions ?? []).map((id) => k.lazy?.load(k, id));
  // Extensions' resources by kind: `math: true` loads what eager and loaded lazy extensions provide (D178).
  if (req.math) {
    tasks.push(
      Promise.all(extLoads).then(() =>
        Promise.all([
          ...k.hooks.provided('math').map((n) => n.load()),
          ...(k.lazy?.provided(k, 'math') ?? []).map((n) => n.load()),
        ])
      )
    );
  } else {
    tasks.push(...extLoads);
  }
  for (const name of req.iconPacks ?? []) tasks.push(k.iconPacks.load(name));
  if (req.embeds) tasks.push(k.blocks.load());
  tasks.push(loadFontTables(k, k.site));
  try {
    await Promise.all(tasks);
  } catch (e) {
    throw toMermaidError(e);
  }
}
