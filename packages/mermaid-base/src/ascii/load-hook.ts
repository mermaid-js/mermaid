/** Resolve a diagram's text-only code in the registry that requested it (D76, D931). */
import { cellLayout } from '@mermaid-js/core/internal/cell-layout';
import type { AnyAsciiHook, AnyPlugin, Entry, Registry } from '../registry.ts';

export async function loadAscii(
  plugin: AnyPlugin,
  entry: Entry,
  slot: { hook?: AnyAsciiHook },
  layouts: Registry['cellLayouts']
): Promise<AnyAsciiHook | undefined> {
  if (!plugin.ascii && !entry.loadAscii) return undefined;
  const loadLayout = plugin[cellLayout];
  if (loadLayout && !layouts.has(plugin)) layouts.set(plugin, await loadLayout());
  const registered = plugin.ascii?.bind(plugin) ?? slot.hook;
  if (registered || !entry.loadAscii) return registered;
  const hook = await entry.loadAscii();
  if (typeof hook !== 'function')
    throw new TypeError(`The ascii entry of "${entry.id}" has no ascii function`);
  slot.hook = hook;
  return hook;
}
