/**
 * Public mermaid API (DESIGN §3): render, prepare, renderSync, preload, parse, initialize,
 * detectType, supportsFormat and the register functions. The v12 `mermaidAPI` object is
 * removed (R-API-5). `run` and `mount` are the DOM adapter (`@mermaid-js/mermaid-base`).
 */
import type { LayoutLoader, Mermaid } from '@mermaid-js/mermaid-base';
import { createInstance } from '@mermaid-js/mermaid-base/internal';
import { FIRST_PARTY } from './generated/registry.gen.ts';
import { VERSION } from './version.ts';

export {
  MermaidError,
  NotLoadedError,
  renderErrorSvg,
  UnsupportedFormatError,
  readManifest,
  type AsyncIconLoader,
  type DiagramPlugin,
  type ExtensionClaim,
  type ExtensionPlugin,
  type ExternalDiagram,
  type FontRange,
  type FontTable,
  type HookContext,
  type IconifyAlias,
  type IconifyIcon,
  type IconifyJSON,
  type IconLoader,
  type IconPacks,
  type IconPackState,
  type InitializeConfig,
  type IntegratorOptions,
  type LaidOut,
  type LayoutLoader,
  type LazyDiagram,
  type ManifestPlugin,
  type Mermaid,
  type MermaidConfig,
  type MermaidErrorCode,
  type Mounted,
  type MountOptions,
  type ParseErrorHandler,
  type ParseOptions,
  type ParseResult,
  type PluginManifest,
  type PreloadRequest,
  type Prepared,
  type RenderOptions,
  type RenderResult,
  type Resource,
  type RunOptions,
  type SvgRenderOptions,
  type SyncIconLoader,
  type TextRenderContext,
  type TextRenderOptions,
  type TextRenderResult,
  type Warning,
} from '@mermaid-js/mermaid-base';

/** First-party drawing parts loaded with a layout (spec #528, #651). */
const LAYOUT_PARTS: ReadonlyMap<string, LayoutLoader['loader']> = new Map([
  // Flowchart's lane drawing, loaded with `swimlane` so a plain flowchart never loads it (R-PERF-1).
  ['flowchartLanes', () => import('@mermaid-js/diagram-flowchart/lanes') as never],
]);

/**
 * A new `mermaid` API object, with its own registry and defaults and every first-party diagram.
 */
export function createMermaid(): Mermaid {
  return createInstance(FIRST_PARTY, FIRST_PARTY, { layoutParts: LAYOUT_PARTS, version: VERSION });
}

const mermaid = createMermaid();

export const {
  render,
  prepare,
  renderSync,
  preload,
  parse,
  initialize,
  run,
  mount,
  contentLoaded,
  detectType,
  supportsFormat,
  registerExternalDiagrams,
  registerLayoutLoaders,
  registerIconPacks,
  setParseErrorHandler,
  init,
  getRegisteredDiagramsMetadata,
} = mermaid;

// v12's `startOnLoad`: in a browser, `run()` once the page has loaded.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('load', mermaid.contentLoaded, false);
}

export default mermaid;
