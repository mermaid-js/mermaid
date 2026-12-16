/** Adapt manifest-backed diagram, extension and layout modules to the registry (D76, D177). */
import type { LayoutManifest, PluginManifest } from '@mermaid-js/core';
import type { LayoutEngine } from '@mermaid-js/core/layout';
import type {
  AnyAsciiHook,
  AnyPlugin,
  Entry,
  LayoutLoader,
  LazyDiagram,
  ManifestPlugin,
  RegisteredExtension,
  Resolved,
} from './registry-types.ts';

/** Extracts a manifest's export from a loaded module, or falls back to `fallback`. */
function moduleExport(
  module: unknown,
  manifest: { readonly export?: string },
  fallback: (m: Record<string, unknown>) => unknown
): unknown {
  if (typeof module !== 'object' || module === null || Array.isArray(module)) return module;
  const m = module as Record<string, unknown>;
  return manifest.export !== undefined ? m[manifest.export] : fallback(m);
}

/** The plugin a loaded entry module holds: `manifest.export`, the default export, or itself. */
const entryExport = (module: unknown, manifest: PluginManifest): unknown =>
  moduleExport(module, manifest, (m) =>
    typeof m.id === 'string' ? m : (m.default ?? m.diagram ?? m.extension)
  );

/** Resolve an activated extension and verify that the manifest named the loaded plugin. */
function resolveExtension(
  manifest: Extract<PluginManifest, { plugin: 'extension' }>,
  module: unknown,
  checkExtension: (value: unknown) => RegisteredExtension
): Resolved {
  const extension = checkExtension(entryExport(module, manifest));
  if (extension.id !== manifest.id)
    throw new TypeError(
      `Extension entry has id "${extension.id}", its manifest says "${manifest.id}"`
    );
  return { extension };
}

/** What a layout entry module holds: `manifest.export`, the default export, or itself. */
const layoutsOf = (module: unknown, manifest: LayoutManifest): unknown =>
  moduleExport(module, manifest, (m) => m.default ?? m.layouts ?? m.layout);

/** A layout manifest (D177) as loaders: each name lazily, one shared load of the entry. */
function layoutPackage(manifest: LayoutManifest, def: ManifestPlugin): LayoutLoader[] {
  const label = manifest.id ?? manifest.names[0]!;
  if (def.detector !== undefined)
    throw new TypeError(`Layout package "${label}" must not have a detector`);
  if (manifest.config !== undefined && def.config === undefined)
    throw new TypeError(`Layout package "${label}" needs its config fragment`);
  let pending: Promise<unknown> | undefined;
  const entry = (): Promise<unknown> => {
    if (!pending) {
      pending = def.load().then((m) => layoutsOf(m, manifest));
      pending.catch(() => (pending = undefined));
    }
    return pending;
  };
  if (def.extension !== undefined && manifest.config === undefined)
    throw new TypeError(`Layout package "${label}" has an extension but no "config" module`);
  return manifest.names.map((name) => ({
    name,
    ...(def.config !== undefined ? { config: def.config } : {}),
    ...(def.extension !== undefined ? { extension: def.extension } : {}),
    supports: manifest.supports,
    loader: async () => {
      const found = await entry();
      if (typeof found === 'function') return found as LayoutEngine;
      const l = Array.isArray(found)
        ? (found as unknown[]).find((x) => (x as LayoutLoader | null)?.name === name)
        : undefined;
      if (typeof (l as LayoutLoader | undefined)?.loader !== 'function')
        throw new TypeError(`Layout entry of "${label}" has no layout "${name}"`);
      return (l as LayoutLoader).loader();
    },
  }));
}

export function resolveManifest(
  manifest: PluginManifest,
  manifestDef: ManifestPlugin,
  module: unknown,
  registry: {
    diagramEntry: (
      def: AnyPlugin | LazyDiagram,
      isPlugin: boolean,
      loadAscii?: () => Promise<AnyAsciiHook>
    ) => Entry;
    checkExtension: (value: unknown) => RegisteredExtension;
  }
): Resolved {
  if (manifest.plugin === 'extension') {
    if (manifestDef.detector !== undefined)
      throw new TypeError(`Extension "${manifest.id}" must not have a detector`);
    return resolveExtension(manifest, module, registry.checkExtension);
  }
  if (manifest.plugin === 'layout') return { layouts: layoutPackage(manifest, manifestDef) };
  const { detector, loadAscii } = manifestDef;
  if (typeof detector !== 'function')
    throw new TypeError(`Diagram "${manifest.id}" needs its detector function`);
  if (manifest.ascii !== undefined && typeof loadAscii !== 'function')
    throw new TypeError(`Diagram "${manifest.id}" needs loadAscii for its ascii entry`);
  return {
    diagram: registry.diagramEntry(
      {
        id: manifest.id,
        detector,
        formats: manifest.formats,
        loader: async () => {
          const plugin = entryExport(await manifestDef.load(), manifest) as AnyPlugin | undefined;
          if (plugin?.id !== manifest.id)
            throw new TypeError(
              `Diagram entry has id "${String(plugin?.id)}", its manifest says "${manifest.id}"`
            );
          return plugin;
        },
      },
      false,
      manifest.ascii === undefined || !loadAscii
        ? undefined
        : async () => {
            const m = (await loadAscii()) as { ascii?: AnyAsciiHook } | AnyAsciiHook | undefined;
            return (typeof m === 'function' ? m : m?.ascii) as AnyAsciiHook;
          }
    ),
  };
}
