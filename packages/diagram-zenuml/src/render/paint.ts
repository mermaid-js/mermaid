/**
 * Theme paint lookups for the ZenUML SVG renderer (D152, D331).
 * Every ZenUML theme variable is read before `openSvgRoot` so the root `style` declares
 * every alias used. Never branches on theme name or `look`.
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  checkCssColor,
  checkStyle,
  type Attrs,
  type Length,
  type Paint,
  type SafeFilter,
  type SafeValue,
  type ThemeRef,
} from '@mermaid-js/core/svg';
import type { ZenumlLayout } from '../layout/index.ts';

export interface ZenumlPaints {
  readonly actor: {
    readonly fill: Paint;
    readonly stroke: Paint;
    readonly strokeWidth: Length;
    readonly text: Paint;
    readonly radius: number;
    readonly glyphBand: number;
  };
  readonly lifeline: Paint;
  readonly starter: Paint;
  readonly message: {
    readonly line: Paint;
    readonly text: Paint;
  };
  readonly activation: {
    readonly fill: Paint;
    readonly stroke: Paint;
  };
  readonly fragment: {
    readonly fill: Paint;
    readonly border: Paint;
    readonly text: Paint;
  };
  readonly divider: {
    readonly fill: Paint;
    readonly border: Paint;
  };
  readonly note?: {
    readonly fill: Paint;
    readonly stroke: Paint;
    readonly text: Paint;
  };
  readonly group?: {
    readonly fill: Paint;
    readonly stroke: Paint;
    readonly text: Paint;
  };
  readonly title?: Paint;
  readonly shadow?: SafeFilter | ThemeRef;
  readonly fontFamily: SafeValue | ThemeRef;
  readonly fontSize: Length;
  readonly dash: {
    readonly message: Attrs['stroke-dasharray'];
    readonly lifeline: Attrs['stroke-dasharray'];
    readonly fragment: Attrs['stroke-dasharray'];
    readonly section: Attrs['stroke-dasharray'];
  };
}

function dashPattern(value: string): Attrs['stroke-dasharray'] {
  return checkStyle([`stroke-dasharray:${value}`]).shape['stroke-dasharray'];
}

/** Validates an author colour (`#HEX` or CSS colour); warns and falls back when invalid. */
export function resolveAuthorColor(
  raw: string | undefined,
  ast: string,
  fallback: Paint,
  warn: RenderContext['warn']
): Paint {
  if (raw === undefined || raw.trim() === '') return fallback;
  const checked = checkCssColor(raw);
  if (checked) return checked;
  warn({
    code: 'STYLE_VALUE_DROPPED',
    message: `Dropped the colour ${JSON.stringify(raw)}: it is not a CSS colour Mermaid allows`,
    astIds: [ast],
  });
  return fallback;
}

/**
 * Reads all 14 ZenUML theme variables plus shared core paints before `openSvgRoot` is called.
 */
export function paints(ctx: Pick<RenderContext, 'theme'>, layout: ZenumlLayout): ZenumlPaints {
  const { theme } = ctx;
  const fontFamily = theme.font();
  const fontSize = theme.length('fontSize');
  const strokeWidth = theme.length('strokeWidth');
  // Read both geometry tokens explicitly so theme tracking records all 14 ZenUML variables.
  const actorRadius = theme.number('zenumlActorRadius');
  const glyphBand = theme.number('zenumlGlyphBand');

  const actor = {
    fill: theme.color('actorBkg'),
    stroke: theme.color('actorBorder'),
    strokeWidth,
    text: theme.color('zenumlActorTextColor'),
    radius: Number.isFinite(actorRadius) && actorRadius >= 0 ? actorRadius : 3,
    glyphBand: Number.isFinite(glyphBand) && glyphBand > 0 ? glyphBand : 0,
  };

  const lifeline = theme.color('zenumlLifelineColor');
  const starter = theme.color('zenumlStarterColor');
  const message = {
    line: theme.color('zenumlMessageColor'),
    text: theme.color('zenumlMessageTextColor'),
  };
  const activation = {
    fill: theme.color('zenumlActivationBkg'),
    stroke: theme.color('zenumlActivationBorder'),
  };
  const fragment = {
    fill: theme.color('zenumlFragmentBkg'),
    border: theme.color('zenumlFragmentBorder'),
    text: theme.color('zenumlFragmentTextColor'),
  };
  const divider = {
    fill: theme.color('zenumlDividerBkg'),
    border: theme.color('zenumlDividerBorder'),
  };

  const note =
    layout.comments.length > 0
      ? {
          fill: theme.color('noteBkgColor'),
          stroke: theme.color('noteBorderColor'),
          text: theme.color('noteTextColor'),
        }
      : undefined;

  const group =
    layout.groups.length > 0
      ? {
          fill: theme.color('clusterBkg'),
          stroke: theme.color('clusterBorder'),
          text: actor.text,
        }
      : undefined;

  const title = layout.title ? theme.color('titleColor') : undefined;
  const shadow = theme.value('dropShadow') === 'none' ? undefined : theme.filter('dropShadow');

  return {
    actor,
    lifeline,
    starter,
    message,
    activation,
    fragment,
    divider,
    ...(note ? { note } : {}),
    ...(group ? { group } : {}),
    ...(title ? { title } : {}),
    ...(shadow ? { shadow } : {}),
    fontFamily,
    fontSize,
    dash: {
      message: dashPattern('4 4'),
      lifeline: dashPattern('4 4'),
      fragment: dashPattern('3 3'),
      section: dashPattern('4 3'),
    },
  };
}
