/**
 * Theme paint lookups for the ZenUML SVG renderer (D152, D331).
 * Every ZenUML theme variable is read before `openSvgRoot` so the root `style` declares
 * every alias used. Never branches on theme name or `look`.
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  checkColor,
  checkCssColor,
  checkStyle,
  type Attrs,
  type Length,
  type Paint,
  type SafeValue,
  type ThemeRef,
} from '@mermaid-js/core/svg';
import { numberBadgeOpacity } from './group-ink.ts';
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
  readonly frame: { readonly fill: Paint; readonly border: Paint };
  readonly lifeline: Paint;
  readonly starter: Paint;
  readonly message: {
    readonly line: Paint;
    readonly text: Paint;
    readonly fontSize: number;
  };
  readonly activation: {
    readonly fill: Paint;
    readonly stroke: Paint;
  };
  readonly fragment: {
    readonly fill: Paint;
    readonly border: Paint;
    readonly text: Paint;
    readonly tab: {
      readonly text: Paint;
      readonly rule: Paint;
      readonly fillOpacity: Attrs['fill-opacity'];
      readonly badgeOpacity: number;
      readonly number: Paint;
    };
  };
  readonly divider: {
    readonly fill: Paint;
    readonly border: Paint;
    readonly text: Paint;
  };
  readonly comment: Paint;
  readonly sequence: Paint;
  readonly group?: {
    readonly titleFill: Paint;
    readonly fill: Paint;
    readonly stroke: Paint;
    readonly text: Paint;
  };
  readonly title?: Paint;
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

function fragmentPaints(theme: RenderContext['theme'], sequence: Paint): ZenumlPaints['fragment'] {
  const fragmentText = theme.color('zenumlFragmentTextColor');
  const darkTabInk = theme.dark
    ? (theme.ink(theme.value('zenumlFragmentBkg')) ?? fragmentText)
    : undefined;
  return {
    fill: theme.color('zenumlFragmentBkg'),
    border: theme.color('zenumlFragmentBorder'),
    text: fragmentText,
    tab: {
      text: darkTabInk ?? fragmentText,
      rule: checkColor(theme.dark ? '#000000' : '#e5e7eb') ?? theme.color('zenumlFragmentBorder'),
      fillOpacity: theme.dark ? 1 : checkStyle(['fill-opacity:0.498']).shape['fill-opacity'],
      badgeOpacity: numberBadgeOpacity(theme),
      number: darkTabInk ?? sequence,
    },
  };
}

/**
 * Reads all 14 ZenUML theme variables plus shared core paints before `openSvgRoot` is called.
 */
export function paints(ctx: Pick<RenderContext, 'theme'>, layout: ZenumlLayout): ZenumlPaints {
  const { theme } = ctx;
  const fontFamily = theme.font('zenumlFontFamily');
  const fontSize = theme.length('fontSize');
  const strokeWidth = theme.length('zenumlActorStrokeWidth');
  // Read both geometry tokens explicitly so theme tracking records all 14 ZenUML variables.
  const actorRadius = theme.number('zenumlActorRadius');
  const glyphBand = theme.number('zenumlGlyphBand');

  const actor = {
    fill: theme.color('zenumlActorBkg'),
    stroke: theme.color('zenumlActorBorder'),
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
    fontSize: theme.number('fontSize') + 1,
  };
  const activation = {
    fill: theme.color('zenumlActivationBkg'),
    stroke: theme.color('zenumlActivationBorder'),
  };
  const sequence = theme.color('zenumlSequenceColor');
  const fragment = fragmentPaints(theme, sequence);
  const divider = {
    fill: theme.color('zenumlDividerBkg'),
    border: theme.color('zenumlDividerBorder'),
    text: theme.color('zenumlDividerTextColor'),
  };

  const frame = {
    fill: theme.color('zenumlFrameBkg'),
    border: theme.color('zenumlFrameBorder'),
  };
  const comment = theme.color('zenumlCommentColor');
  const group =
    layout.groups.length > 0
      ? {
          fill: 'none' as const,
          titleFill: frame.fill,
          stroke: frame.border,
          text: actor.text,
        }
      : undefined;

  const title = layout.title ? actor.text : undefined;

  return {
    actor,
    lifeline,
    starter,
    message,
    activation,
    fragment,
    divider,
    frame,
    comment,
    sequence,
    ...(group ? { group } : {}),
    ...(title ? { title } : {}),

    fontFamily,
    fontSize,
    dash: {
      message: dashPattern('6 4'),
      lifeline: dashPattern('5 5'),
      fragment: dashPattern('3 3'),
      section: dashPattern('4 3'),
    },
  };
}
