/**
 * Lazy registration helpers for `Registry` (`registerExternal` and `registerDiscovered`) and
 * `DiscoveryQueue` settling, loaded on first plugin registration so plain first-party renders
 * never carry registration code.
 */
import { readManifest, type ExtensionPlugin, type Warning } from '@mermaid-js/core';
import { why } from './errors.ts';
import { resolveManifest } from './manifest-loaders.ts';
import { checkLayout, kindOf, needs, refuseNonDiagrams } from './plugin-kind.ts';
import {
  checkExtension,
  checkLayoutExtension,
  isElkName,
  unwrap,
  type AnyAsciiHook,
  type AnyPlugin,
  type DiscoveredEntry,
  type DiscoveredPlugin,
  type DiscoveryBatch,
  type Entry,
  type LayoutLoader,
  type LazyDiagram,
  type ManifestPlugin,
  type MermaidPlugin,
  type RegistrationHost,
  type Resolved,
  type SkippedPlugin,
} from './registry-types.ts';

type Origin = Omit<DiscoveredEntry<unknown>, 'value'>;
type SkipFn = (pkg: string, reason: string) => void;

/** The id of an extension (given, or by manifest) without loading it; else undefined. */
function extensionIdOf(def: MermaidPlugin): string | undefined {
  try {
    const kind = kindOf(def);
    if (kind === 'extension') return (def as ExtensionPlugin).id;
    if (kind !== 'manifest') return undefined;
    const manifest = readManifest((def as ManifestPlugin).manifest);
    return manifest.plugin === 'extension' ? manifest.id : undefined;
  } catch {
    return undefined;
  }
}

function checkDiagram(def: AnyPlugin | LazyDiagram, eager: boolean): void {
  const p = def as unknown as Record<string, unknown>;
  if (typeof p.id !== 'string' || p.id === '')
    throw new TypeError('A diagram plugin needs a non-empty string id');
  needs(`Diagram "${p.id}"`, p, eager ? ['detector', 'parse', 'render'] : ['detector', 'loader']);
}

/** The registry row of a third-party diagram (checked; `isPlugin`: given eagerly). */
export function diagramEntry(
  def: AnyPlugin | LazyDiagram,
  isPlugin: boolean,
  loadAscii?: () => Promise<AnyAsciiHook>
): Entry {
  checkDiagram(def, isPlugin);
  const load = isPlugin
    ? () => Promise.resolve(def as AnyPlugin)
    : async (): Promise<AnyPlugin> => unwrap<AnyPlugin>(await (def as LazyDiagram).loader());
  return {
    type: def.id,
    id: def.id,
    formats: def.formats ?? ['svg'],
    detect: (_firstParty, clean, config) => def.detector(clean(), config),
    load,
    ...(isPlugin ? { eager: def as AnyPlugin } : {}),
    ...(loadAscii ? { loadAscii } : {}),
  };
}

/** The order entries were handed over in, whichever finished registering first. */
const bySeq = (a: { readonly seq: number }, b: { readonly seq: number }): number => a.seq - b.seq;

/** Why a discovered layout cannot take this name, in diagnostic priority order. */
function layoutConflict(
  name: string,
  duplicate: boolean,
  firstParty: boolean,
  owner: DiscoveredEntry<unknown> | undefined,
  seq: number
): string | undefined {
  if (typeof (name as unknown) !== 'string' || name === '') return 'a layout name is empty';
  if (duplicate) return `layout "${name}" was already discovered`;
  if (firstParty) return `"${name}" is a first-party layout`;
  if (owner && owner.seq < seq) return `layout "${name}" belongs to "${owner.package}"`;
  return undefined;
}

/** Checks one `registerPlugins` input; loads an extension's entry (its activation). */
async function resolvePlugin(def: MermaidPlugin): Promise<Resolved> {
  const kind = kindOf(def);
  if (kind === 'extension') return { extension: checkExtension(def) };
  if (kind === 'layout') {
    checkLayout(def as LayoutLoader);
    return { layouts: [def as LayoutLoader] };
  }
  if (kind !== 'manifest') {
    const isPlugin = kind === 'plugin';
    return { diagram: diagramEntry(def as AnyPlugin | LazyDiagram, isPlugin) };
  }
  const manifestDef = def as ManifestPlugin;
  const manifest = readManifest(manifestDef.manifest);
  const module =
    manifest.plugin === 'extension' && manifestDef.detector === undefined
      ? await manifestDef.load()
      : undefined;
  return resolveManifest(manifest, manifestDef, module, { diagramEntry, checkExtension });
}

async function applyExternalDiagram(
  host: RegistrationHost,
  entry: Entry,
  lazyLoad: boolean,
  replace: boolean
): Promise<void> {
  const id = entry.id!;
  if (host.firstPartyNames.has(id)) {
    if (!replace)
      throw new TypeError(
        `"${id}" is a first-party diagram id or type; pass { replace: true } to replace it`
      );
    host.replaced.set(id, entry);
  } else {
    const at = host.external.findIndex((e) => e.id === id);
    if (at >= 0) host.external[at] = entry;
    else host.external.push(entry);
  }
  const text = host.reset(id);
  if (text) await text;
  if (!entry.eager && !lazyLoad) await host.load(id);
}

export async function registerExternal(
  host: RegistrationHost,
  defs: readonly (MermaidPlugin | readonly LayoutLoader[])[],
  lazyLoad: boolean,
  replace: boolean,
  diagramsOnly: boolean
): Promise<void> {
  const flat: MermaidPlugin[] = defs.flat();
  if (diagramsOnly) refuseNonDiagrams(flat);
  for (const def of flat) {
    const r = await resolvePlugin(def);
    if ('layouts' in r) host.registerLayouts(r.layouts);
    else if ('extension' in r) host.registerExtension(r.extension);
    else await applyExternalDiagram(host, r.diagram, lazyLoad, replace);
  }
}

function placeDiscovered<T extends { readonly id?: string }>(
  list: DiscoveredEntry<T>[],
  from: Origin,
  kind: 'extension' | 'diagram',
  value: T,
  skip: SkipFn,
  beforePlace?: () => void
): void {
  const id = value.id!;
  const ownerIndex = list.findIndex((d) => d.value.id === id);
  const owner = ownerIndex >= 0 ? list[ownerIndex] : undefined;
  if (owner && owner.seq < from.seq)
    throw new TypeError(`${kind} "${id}" belongs to "${owner.package}"`);
  beforePlace?.();
  if (owner) {
    skip(owner.package, `${kind} "${id}" belongs to "${from.package}"`);
    list.splice(ownerIndex, 1);
  }
  list.push({ ...from, value });
  list.sort(bySeq);
}

function validateLoaders(host: RegistrationHost, loaders: readonly LayoutLoader[]): void {
  for (const f of new Set(loaders.flatMap((l) => [l.config, l.extension?.config])))
    if (f !== undefined) host.checkFragment(f);
  for (const l of loaders) if (l.extension !== undefined) checkLayoutExtension(l.extension);
}

function registerDiscoveredLayout(
  host: RegistrationHost,
  from: Origin,
  item: LayoutLoader,
  known: Set<string>,
  skip: SkipFn
): void {
  const { name, loader, config, extension, supports } = item;
  const pkg = from.package;
  const key = `${pkg}\0layout\0${String(name)}`;
  const ownerIndex = host.discoveredLayouts.findIndex((d) => d.name === name);
  const owner = ownerIndex >= 0 ? host.discoveredLayouts[ownerIndex] : undefined;
  const reason = layoutConflict(
    name,
    known.has(key),
    host.isFirstPartyLayout(name),
    owner,
    from.seq
  );
  if (reason !== undefined) {
    skip(pkg, reason);
    return;
  }
  known.add(key);
  if (config !== undefined) host.addFragment(config);
  if (extension?.config !== undefined) host.addFragment(extension.config);
  if (owner) {
    skip(owner.package, `layout "${name}" belongs to "${pkg}"`);
    host.discoveredLayouts.splice(ownerIndex, 1);
  }
  host.discoveredLayouts.push({ ...from, name, value: loader, extension, supports });
  if (isElkName(name)) host.markElkRegistered();
  if (!host.layoutLoaders.has(name)) host.forgetLayout(name);
}

function discoverLayouts(
  host: RegistrationHost,
  from: Origin,
  loaders: readonly LayoutLoader[],
  known: Set<string>,
  skip: SkipFn
): void {
  validateLoaders(host, loaders);
  for (const item of loaders) registerDiscoveredLayout(host, from, item, known, skip);
}

function discoverPlugin(
  host: RegistrationHost,
  from: Origin,
  r: Resolved | { explicit: string },
  claim: (key: string) => void,
  skip: SkipFn,
  known: Set<string>
): Promise<unknown> | void {
  const pkg = from.package;
  if ('explicit' in r) return void claim(`${pkg}\0extension\0${r.explicit}`);
  if ('layouts' in r) {
    discoverLayouts(host, from, r.layouts, known, skip);
    return;
  }
  if ('extension' in r) {
    const id = r.extension.id;
    claim(`${pkg}\0extension\0${id}`);
    if (host.explicitExtensions.some((e) => e.id === id)) return;
    placeDiscovered(
      host.discoveredExtensions,
      from,
      'extension',
      r.extension,
      skip,
      () => r.extension.config !== undefined && host.addFragment(r.extension.config)
    );
    return;
  }
  const entry = r.diagram;
  const id = entry.id!;
  claim(`${pkg}\0diagram\0${id}`);
  if (host.firstPartyNames.has(id))
    throw new TypeError(`"${id}" is a first-party diagram id or type`);
  placeDiscovered(host.discovered, from, 'diagram', entry, skip);
  return host.reset(id);
}

/** A discovered plugin, resolved; an explicit extension of the same id wins without loading it. */
async function resolveDiscovered(
  host: RegistrationHost,
  def: MermaidPlugin
): Promise<Resolved | { explicit: string }> {
  const id = extensionIdOf(def);
  if (id !== undefined && host.explicitExtensions.some((e) => e.id === id)) return { explicit: id };
  return resolvePlugin(def);
}

function applyDiscoveredLayoutItem(
  host: RegistrationHost,
  from: Origin,
  item: Extract<DiscoveredPlugin, { kind: 'layout' }>,
  known: Set<string>,
  skip: SkipFn
): void {
  if (typeof item.loader !== 'function') throw new TypeError('its layout loader is missing');
  if (!Array.isArray(item.names as unknown) || item.names.length === 0)
    throw new TypeError('it names no layouts');
  const loaders = item.names.map((n) => ({ ...item, name: n }));
  discoverLayouts(host, from, loaders, known, skip);
}

async function applyDiscoveredEntry(
  host: RegistrationHost,
  item: DiscoveredPlugin,
  pending: Promise<Resolved | { explicit: string }> | undefined,
  seq: number,
  claim: (key: string) => void,
  skip: SkipFn
): Promise<void> {
  const { package: name, kind } = item as { package?: unknown; kind?: unknown };
  const pkg = typeof name === 'string' ? name : '';
  const from = { package: pkg, seq };
  try {
    if (pkg === '') throw new TypeError('it has no package name');
    if (kind !== 'layout' && kind !== 'plugin')
      throw new TypeError(`unknown kind ${JSON.stringify(kind)}`);
    if (item.kind === 'layout') applyDiscoveredLayoutItem(host, from, item, host.claimed, skip);
    else {
      const text = discoverPlugin(host, from, (await pending)!, claim, skip, host.claimed);
      if (text) await text;
    }
  } catch (e) {
    skip(pkg || '(unnamed)', why(e));
  }
}

export async function registerDiscovered(
  host: RegistrationHost,
  list: readonly DiscoveredPlugin[],
  first: number
): Promise<SkippedPlugin[]> {
  const warnings: SkippedPlugin[] = [];
  const skip: SkipFn = (pkg, reason) =>
    void warnings.push({
      code: 'PLUGIN_SKIPPED',
      message: `Plugin package "${pkg}" was skipped: ${reason}`,
      package: pkg,
    });
  const claim = (key: string): void => {
    if (host.claimed.has(key)) throw new TypeError('it was already discovered');
    host.claimed.add(key);
  };
  const resolved = list.map((item) => {
    const { package: name, kind } = item as { package?: unknown; kind?: unknown };
    if (kind !== 'plugin' || typeof name !== 'string' || name === '') return undefined;
    const p = resolveDiscovered(host, (item as { plugin: MermaidPlugin }).plugin);
    p.catch(() => undefined);
    return p;
  });
  for (const [i, item] of list.entries())
    await applyDiscoveredEntry(host, item, resolved[i], first + i, claim, skip);
  return warnings;
}

/** Whether `p` settles before `deadline` (a time from `Date.now()`). */
function settlesBy(p: Promise<unknown>, deadline: number): Promise<boolean> {
  const left = deadline - Date.now();
  if (left <= 0) return Promise.resolve(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.then(
      () => true,
      () => true
    ),
    new Promise<boolean>((done) => (timer = setTimeout(() => done(false), left))),
  ]).finally(() => clearTimeout(timer));
}

/** One `PLUGIN_SKIPPED` warning per entry of `list`, each naming its package. */
function skippedAll(list: readonly DiscoveredPlugin[], reason: string): SkippedPlugin[] {
  return list.map((item) => {
    const { package: name } = item as { package?: unknown };
    const pkg = typeof name === 'string' && name !== '' ? name : '(unnamed)';
    return {
      code: 'PLUGIN_SKIPPED',
      message: `Plugin package "${pkg}" was skipped: ${reason}`,
      package: pkg,
    };
  });
}

export function skippedFailed(list: readonly DiscoveredPlugin[], e: unknown): SkippedPlugin[] {
  return skippedAll(list, `its registration failed: ${why(e)}`);
}

export async function settleDiscovery(
  adding: Map<Promise<unknown>, DiscoveryBatch>,
  skipped: Warning[]
): Promise<void> {
  while (adding.size > 0) {
    const [pending, { list, deadline, limit }] = adding.entries().next().value!;
    if (!(await settlesBy(pending, deadline)) && adding.delete(pending))
      skipped.push(
        ...skippedAll(list, `it did not finish within ${limit} ms; rendering without it.`)
      );
  }
}
