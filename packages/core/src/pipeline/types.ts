/**
 * The diagram plugin contract and the per-render context (DESIGN §3, §12.1).
 */
import type { ResolvedConfig } from '../config/resolve.ts';
import type { LayoutGraph, LayoutModel } from '../layout/types.ts';
import type { UnitProfile } from '../layout/units.ts';
import type { Limits } from '../limits/index.ts';
import type { AstNode } from '../parser-kit/ast.ts';
import type { RelatedInfo } from '../parser-kit/diagnostics.ts';
import type { Range } from '../parser-kit/positions.ts';
import type { LeanParseResult, ParseOutput, ParseResult } from '../parser-kit/result.ts';
import type { PreprocessResult } from '../preprocess/preprocess.ts';
import type { EmbeddedSvg, OutlinePaint } from '../svg/types.ts';
import type { SvgFragment, SvgWriter } from '../svg/writer.ts';
import type { SecurityLevel } from '../svg/url-policy.ts';
import type { InlineSpans } from '../text/inline.ts';
import type { Measurer } from '../text/measurer.ts';
import type { DiagramThemeTable } from '../theme/diagram.ts';
import type { Theme } from '../theme/theme.ts';
import type { Resource } from './errors.ts';
import type { IconPacks } from './icon-packs.ts';

/** A problem that did not stop the render, as returned in `RenderResult.warnings`. */
export interface Warning {
  readonly code: string;
  readonly message: string;
  /** UTF-16 offset range in the source text, when produced by preprocessing or parsing (D947). */
  readonly range?: Range;
  /** Secondary source locations (e.g. an earlier duplicate declaration), when present (D947). */
  readonly related?: readonly RelatedInfo[];
  /** Config key path, for config warnings. */
  readonly path?: string;
  /** Where a config value came from (`initialize`, `frontMatter`, `directive`). */
  readonly source?: string;
  /** Text output (D82): the feature kind an `ASCII_DROPPED` warning is about. */
  readonly feature?: string;
  /** Text output (D82): the shapes an `ASCII_SHAPE` warning lists. */
  readonly shapes?: readonly string[];
  /** AST ids of what the warning is about (`ASCII_DROPPED`, `ASCII_SHAPE`, `ASCII_ROUTE`). */
  readonly astIds?: readonly string[];
}

/** What `parse` gets: the frozen config and the source already preprocessed. */
export interface DiagramParseContext {
  readonly config: ResolvedConfig;
  readonly preprocessed: PreprocessResult;
  /** Features extension plugins handle (e.g. `callbacks`). */
  readonly claims?: readonly string[];
  /** Integrator limits (R-SEC-5) the parse enforces (edges, nodes, depth); defaults when absent. */
  readonly limits?: Limits;
  /**
   * Only the drawing reads this parse: the plugin may parse lean (`LeanParseOptions`) and return
   * a `LeanParseResult`. A plugin that ignores it and returns a full result is correct too.
   */
  readonly lean?: boolean;
  /** With {@link lean}: the draw writes `data-ast`, so the model needs its AST ids. */
  readonly astIds?: boolean;
}

/**
 * One render's context (DESIGN §3). Created per call; everything but the warning sink is
 * read-only. It is the only thing layout and render receive.
 */
export interface RenderContext {
  readonly config: ResolvedConfig;
  readonly measurer: Measurer;
  /** Lengths for layout (D77): `pxProfile` for SVG, a cell profile for ASCII. */
  readonly units: UnitProfile;
  /** One render's theme: it records the variables used, so it is never shared. */
  readonly theme: Theme;
  /** The level resolved once per render from `config.securityLevel` (D854). */
  readonly securityLevel: SecurityLevel;
  /** Prefix of every id the output writes. */
  readonly idPrefix: string;
  /** The root `<svg id>`: the integrator's explicit id, on the outermost drawing only. */
  readonly rootId?: string | undefined;
  /** Written as `data-mermaid-version`. */
  readonly version: string;
  /** Integrator link schemes for URLs (default http, https, mailto). */
  readonly linkSchemes?: readonly string[];
  /**
   * True when the integrator asked for a deterministic render (R-TEXT-4): an extension that
   * measures with the DOM then leaves the label to core (D695).
   */
  readonly deterministic?: boolean;
  /** The layout engine named by `layout` config. */
  layout(graph: LayoutGraph): LayoutModel;
  /**
   * The instant the diagram treats as now, in ms since the epoch (D270): `RenderOptions.now`,
   * or the clock the `mermaid` API read at the call (D275). Core never reads the clock.
   */
  readonly now?: number;
  /**
   * `RenderOptions.availableWidth` in the profile's units (R-LAYOUT-5, D272), for a custom
   * layout; `ctx.layout()` already passes it to the graph engine. Absent unless asked for.
   */
  readonly availableWidth?: number;
  /** Integrator-only limits (R-SEC-5): `resolveLimits(initialize config, limits option)`. */
  readonly limits: Limits;
  /**
   * `false`: the draw writes no `data-ast` attribute (R-PARSE-8); the writer drops it. Absent or
   * `true`: it is written as the plugin gives it.
   */
  readonly dataAst?: boolean;
  /**
   * The API object's icon packs (D294), for an icons extension's hooks: a view without the
   * loader `ResourceRequest.iconPacks` has, so a draw cannot start one (R-ARCH-6).
   */
  readonly iconPacks?: IconPacks;
  /**
   * The extensions' inline-box providers for this render (D177), for `layoutLabel`'s `inline`
   * option. In text output it boxes nothing: every span is shown as written, with one
   * `ASCII_DROPPED` warning per feature (D179).
   */
  readonly inline?: InlineSpans;
  /**
   * The extensions' glyphs (D293), for icons a diagram draws outside labels (flowchart icon
   * shapes, mindmap `::icon()`): `name` as written (`fa:bell`), drawn in a `size` px square at
   * the origin (the provider fits it, xMidYMid meet); `null` when an extension reported it
   * unresolved (and warns `ICON_NOT_RENDERED`, D291); `undefined` when none has it (or it is a
   * placeholder). Asked with `pending: true`, a placeholder is `'pending'` instead (an extension
   * has the glyph, but its data is still loading, D299), so `undefined` is only a name no
   * extension has. Absent when no extension has `glyphs`, and in text output.
   */
  readonly icon?: IconLookup;
  /**
   * The part of the plugin's drawing that this render's layout brings (`layoutParts`), loaded
   * by this API object: its module's default export. Only on a render that layout laid out:
   * absent for a stand-in engine, text output, or a layout with no part.
   */
  readonly layoutPart?: unknown;
  /**
   * Whether the name in `config.layout` found a layout: a built-in one, or one that is
   * registered. False when the name is unknown or its plugin is not registered
   * (`LAYOUT_UNKNOWN`, `ELK_NOT_INSTALLED`): the diagram's own default engine then draws, or
   * `layered`. True also while a registered layout is not loaded yet and `layered` draws in its
   * place (`placeholders`). Absent outside a graph layout and in a context that `mermaid` did
   * not make. A diagram that treats engines differently reads it with the name (D792), not the
   * name alone.
   */
  readonly layoutFound?: boolean;
  /**
   * The diagrams this one embeds (ADR-15), rendered before the draw: the block with this id
   * (`ParseResult.embeds`), for `SvgWriter.embed()`. Absent when there are none, in text
   * output ({@link TextRenderContext.embedText} instead), and when the plugin is called without
   * `mermaid`: a host then draws a stand-in.
   */
  readonly embed?: (id: string) => EmbeddedDiagram | undefined;
  /**
   * The type of the folded block with this id (#670), detected from its type line only (its
   * plugin id, or the type name for a type without one); the block is never drawn. Absent when
   * there is none and when the plugin is called without `mermaid`.
   */
  readonly foldedType?: (id: string) => string | undefined;
  warn(warning: Warning): void;
}

/** A rendered embedded diagram (ADR-15): its root `<svg>` at its natural size, in px. */
export interface EmbeddedDiagram {
  readonly width: number;
  readonly height: number;
  readonly svg: EmbeddedSvg;
}

/**
 * An embedded diagram in text output (ADR-15, ADR-14): its drawing, `\n` line ends, `columns`
 * cells wide and `rows` lines high. A type without text output is its type in brackets
 * (`[classDiagram]`), and `mermaid` warns for it.
 */
export interface EmbeddedText {
  readonly styledRows?: readonly (readonly StyledTextRun[])[];
  readonly text: string;
  readonly columns: number;
  readonly rows: number;
}

/** {@link RenderContext.icon}: `'pending'` (a placeholder) only for a caller that asks for it. */
export interface IconLookup {
  (
    name: string,
    size: number,
    options: GlyphOptions & { readonly pending: true }
  ): SvgFragment | 'pending' | null | undefined;
  (name: string, size: number, options?: GlyphOptions): SvgFragment | null | undefined;
}

/** How {@link RenderContext.icon} resolves a name. */
export interface IconOptions {
  /** The pack a name without a prefix comes from (v12's `fallbackPrefix`); none when absent. */
  readonly fallbackPrefix?: string;
}

/** How {@link RenderContext.icon} resolves and paints a glyph. */
export interface GlyphOptions extends IconOptions {
  /**
   * What the glyph's `currentColor` paints take (D298): a colour, which the provider sets as the
   * glyph's `color`, or the render's gradient (`url(#…)`), which it puts in place of each
   * `currentColor` fill and stroke. Absent, they stay `currentColor`.
   */
  readonly paint?: OutlinePaint;
}

/**
 * An icon a diagram draws outside labels ({@link DiagramPlugin.icons}): its name as written, or
 * that name with the `fallbackPrefix` the diagram passes to {@link RenderContext.icon} for it.
 */
export type DiagramIcon = string | ({ readonly name: string } & IconOptions);

/** Semantic ownership of a terminal cell (D931). */
export type TextRole = 'label' | 'border' | 'connector' | 'axis' | 'series' | 'fill';

export interface StyledTextRun {
  readonly text: string;
  readonly role?: TextRole;
  readonly series?: number;
  readonly style?: {
    readonly foreground?: string;
    readonly background?: string;
    readonly bold?: boolean;
    readonly italic?: boolean;
  };
}

/**
 * What a diagram's `ascii` hook gets (DESIGN §6.3, D82): the render context, laid out in
 * cells (`units.id === 'cell'`, the cell measurer), plus the front-matter title and the AST.
 */
export interface TextRenderContext extends RenderContext {
  /**
   * Marks a horizontal span in the final drawing. Later marks replace earlier ownership.
   * To style a U+200B at a cell boundary, mark width zero there, in text order.
   */
  readonly styleCells?: (
    x: number,
    y: number,
    width: number,
    owner: Omit<StyledTextRun, 'text'>
  ) => void;
  /** The front-matter `title`; a hook prints it centred on the first line (D82). */
  readonly title?: string;
  /** The parse's AST, for the AST ids of drop warnings. */
  readonly ast?: AstNode;
  /**
   * The diagrams this one embeds (ADR-15), drawn as text before the draw, by block id. Absent
   * when there are none and when the plugin is called without `mermaid`.
   */
  readonly embedText?: (id: string) => EmbeddedText | undefined;
}

/** A diagram's `ascii` hook: `(model, layout, ctx) → text` (D76). */
export type AsciiHook<M = unknown, L = unknown> = (
  model: M,
  layout: L,
  ctx: TextRenderContext
) => string;

/** A diagram plugin (DESIGN §12.1). `M` is its model, `L` its layout. */
export interface DiagramPlugin<M = unknown, L = unknown> {
  /** Its plugin kind (D920): `registerPlugins` checks a tagged plugin as this kind. */
  readonly kind?: 'diagram';
  /** Also the config section that holds its options (`flowchart`), unless `configSection` names it. */
  readonly id: string;
  /**
   * The config section that holds its options when it is not `id`: v12's name, which documents
   * already use (`wardley-beta` for `wardley`, D421). Front matter, `%%{init}` (its `config` key
   * included) and `configDefaults` all go to it.
   */
  readonly configSection?: string;
  readonly aliases?: readonly string[];
  /**
   * v12's detector contract (DESIGN §12.1): the text with front matter, directives and `%%`
   * comments removed, and the integrator's config.
   */
  detector(text: string, config?: Readonly<Record<string, unknown>>): boolean;
  /** Output formats; `['svg']` when absent. */
  readonly formats?: readonly ('svg' | 'ascii')[];
  readonly layoutKind: 'graph' | 'custom';
  /**
   * The layout engine a graph diagram is drawn with (D284): `default` when no config layer sets
   * `layout`, and in place of an unknown or uninstalled one; `aliases` map `layout` names (v12's)
   * to engines before lookup. A first-party engine other than `layered` (`tree`) is reached only
   * by plugins that name it here (D285). Without it, `layered`.
   */
  readonly layoutEngine?: {
    readonly default: string;
    readonly aliases?: Readonly<Record<string, string>>;
  };
  /**
   * First-party only (#651): parts of its drawing loaded only with a layout (spec #528:
   * flowchart's swimlane lanes), layout name → the lazily loaded part's name. Only `mermaid`'s
   * own part chunks and its own engines count: any other entry is ignored. A graph render with
   * that layout needs the part as a `layout` resource; the drawing gets it as
   * `RenderContext.layoutPart`.
   */
  readonly layoutParts?: ReadonlyMap<string, string>;
  /**
   * First-party only: the plugin with syntax that few texts use (flowchart's notes, D966), drawn
   * with in its place. `mermaid` loads it for a text that `test` matches, and with the plugin on
   * `preload`. `test` may match a text without that syntax, and has no `g` or `y` flag. Text output
   * takes the hook of the plugin that names it.
   */
  readonly extended?: {
    readonly test: RegExp;
    load(): Promise<DiagramPlugin<M, L>>;
  };
  /** Its config section's defaults. */
  readonly configDefaults?: Readonly<Record<string, unknown>>;
  /**
   * Its own theme variables (D331, spec #414): plain data, loaded with the diagram, keyed by theme
   * traits and never by theme name. Core passes it to `createTheme` for the diagram's renders.
   */
  readonly theme?: DiagramThemeTable;
  /**
   * `text` is the whole source; every range is into it. Never throws. A `LeanParseResult` only
   * when `ctx.lean` asks for one.
   */
  parse(text: string, ctx: DiagramParseContext): ParseResult<M, AstNode> | LeanParseResult<M>;
  /**
   * The plugin's `parse` honours `DiagramParseContext.lean` and `astIds`, and a lean parse
   * without `astIds` keeps every AST id its drawing reads other than as `data-ast`. `mermaid`
   * then draws it without `data-ast` unless the integrator or a registered extension needs it
   * (R-PARSE-8); a plugin without it keeps `data-ast`, as its parse always gives the ids.
   */
  readonly leanParse?: boolean;
  /** Resources the parsed diagram needs beyond the plugin and the layout engine. */
  resources?(parse: ParseOutput<M>, config: ResolvedConfig): readonly Resource[];
  /**
   * Every text the layout hands to core's label layout for `model`, as written (D176, D178).
   * An extension that loads an engine for a delimiter (math's `$$`) scans these instead of
   * every string the parse holds, so a `$$` in a tooltip or URL loads nothing.
   */
  labels?(model: M): readonly string[];
  /**
   * Every icon name the layout draws outside labels for `model`, as written (`fa:bell`, D293):
   * flowchart icon shapes, mindmap `::icon()`, each with the fallback pack it is drawn with, if any.
   * Label icons are in `labels()`. An icons extension reads them through `ResourceRequest.icons`
   * to load only the packs a diagram names.
   */
  icons?(model: M): readonly DiagramIcon[];
  layout?(model: M, ctx: RenderContext): L;
  /** Writes the whole `<svg>` document. */
  render(model: M, layout: L, ctx: RenderContext, w: SvgWriter): void;
  /**
   * Text output (D76): the drawing as text, `\n` line ends, no trailing spaces. First-party
   * plugins ship it as a separate lazily loaded entry (manifest key `ascii`) instead.
   */
  ascii?: AsciiHook<M, L>;
}
