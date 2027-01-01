/**
 * Plugin helpers (D920): each returns its plugin tagged with its kind, so `registerPlugins`
 * checks it as that kind instead of guessing from its members, and the editor checks it against
 * that kind's interface. A layout loader is tagged by hand: `kind: 'layout'`.
 */
import type { ExtensionPlugin } from './extensions.ts';
import type { DiagramPlugin } from './types.ts';

/** A diagram detected eagerly and loaded on first use (`mermaid`'s `LazyDiagram`). */
export interface LazyDescriptor {
  readonly id: string;
  detector(text: string, config?: Readonly<Record<string, unknown>>): boolean;
  /** The plugin, or a module holding it as `diagram` or `default`. */
  loader(): Promise<
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a descriptor loads a diagram of any model and layout type (D920)
    | DiagramPlugin<any, any>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a descriptor loads a diagram of any model and layout type (D920)
    | { diagram: DiagramPlugin<any, any> }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a descriptor loads a diagram of any model and layout type (D920)
    | { default: DiagramPlugin<any, any> }
  >;
}

const tag =
  <K extends string>(kind: K) =>
  <P extends object>(plugin: P): P & { readonly kind: K } => ({ ...plugin, kind });

export const defineDiagram: {
  <M, L>(plugin: DiagramPlugin<M, L>): DiagramPlugin<M, L> & { readonly kind: 'diagram' };
  <P extends LazyDescriptor>(plugin: P): P & { readonly kind: 'diagram' };
} = tag('diagram');

export const defineExtension: <El = unknown, R = unknown>(
  plugin: ExtensionPlugin<El, R>
) => ExtensionPlugin<El, R> & { readonly kind: 'extension' } = tag('extension');
