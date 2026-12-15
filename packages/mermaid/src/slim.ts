/**
 * `mermaid/slim` (D910, D925): the `mermaid` API without first-party diagram loaders.
 * Shares the exact same public API as `@mermaid-js/mermaid-base`, `mermaid`, and
 * `@mermaid-js/mermaid-max`. Prefer installing `@mermaid-js/mermaid-base` directly to avoid
 * installing every first-party diagram package.
 */
import type { Mermaid } from '@mermaid-js/mermaid-base';
import { createBase } from '@mermaid-js/mermaid-base/internal';
import { LAYOUT_PARTS } from './layout-parts.ts';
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
  type FirstPartyDiagramId,
  type FirstPartyDiagramLoader,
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
  type LazyExtension,
  type ManifestPlugin,
  type Mermaid,
  type MermaidConfig,
  type MermaidErrorCode,
  type MermaidPlugin,
  type Mounted,
  type MountOptions,
  type ParseErrorHandler,
  type ParseOptions,
  type ParseResult,
  type PluginManifest,
  type PreloadRequest,
  type Prepared,
  type RegisterOptions,
  type RenderOptions,
  type RenderResult,
  type Resource,
  type RunOptions,
  type SvgRenderOptions,
  type SyncIconLoader,
  type TextRenderContext,
  type TextRenderOptions,
  type TextRenderResult,
  type StyledTextRenderResult,
  type StyledTextRun,
  type TextRole,
  type Warning,
} from '@mermaid-js/mermaid-base';

/** A new `mermaid` API object with its own registry and defaults, and no bundled diagrams. */
export function createMermaid(): Mermaid {
  return createBase(VERSION, LAYOUT_PARTS);
}

const slim = createMermaid();

export const render: Mermaid['render'] = slim.render;
export const prepare: Mermaid['prepare'] = slim.prepare;
export const renderSync: Mermaid['renderSync'] = slim.renderSync;
export const preload: Mermaid['preload'] = slim.preload;
export const parse: Mermaid['parse'] = slim.parse;
export const initialize: Mermaid['initialize'] = slim.initialize;
export const run: Mermaid['run'] = slim.run;
export const mount: Mermaid['mount'] = slim.mount;
export const contentLoaded: Mermaid['contentLoaded'] = slim.contentLoaded;
export const detectType: Mermaid['detectType'] = slim.detectType;
export const supportsFormat: Mermaid['supportsFormat'] = slim.supportsFormat;
export const registerPlugins: Mermaid['registerPlugins'] = slim.registerPlugins;
export const registerExternalDiagrams: Mermaid['registerExternalDiagrams'] =
  slim.registerExternalDiagrams;
export const registerLayoutLoaders: Mermaid['registerLayoutLoaders'] = slim.registerLayoutLoaders;
export const registerIconPacks: Mermaid['registerIconPacks'] = slim.registerIconPacks;
export const setParseErrorHandler: Mermaid['setParseErrorHandler'] = slim.setParseErrorHandler;
export const init: Mermaid['init'] = slim.init;
export const getRegisteredDiagramsMetadata: Mermaid['getRegisteredDiagramsMetadata'] =
  slim.getRegisteredDiagramsMetadata;

export default slim;
