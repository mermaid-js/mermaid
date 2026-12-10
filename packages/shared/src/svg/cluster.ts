/**
 * Shared cluster / namespace frame paint and drawing (flowchart, class, ER).
 */
import type { CheckedStyle, OutlinePaint, SvgWriter } from '@mermaid-js/core/svg';
import type { Theme } from '@mermaid-js/core/theme';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { PaletteTint } from './document.ts';

/** Paint tokens for a cluster / namespace container rectangle and its title. */
export interface ClusterPaint {
  readonly fill: ReturnType<Theme['color']>;
  readonly stroke: OutlinePaint;
  readonly strokeWidth: ReturnType<Theme['length']>;
  readonly radius: number;
  readonly text: ReturnType<Theme['color']>;
}

/** Laid-out cluster geometry (`LayoutModelGroup` shape). */
export interface ClusterBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly title: { readonly x: number; readonly y: number };
}

/** Per-cluster options passed to {@link drawCluster}. */
export interface DrawClusterOptions {
  readonly class: string;
  readonly id: string;
  readonly ast: string | undefined;
  readonly label: MeasuredLabel;
  readonly slot?: PaletteTint | undefined;
  readonly filter?: ReturnType<Theme['filter']> | undefined;
  readonly style?: CheckedStyle | undefined;
  readonly theme?: Pick<Theme, 'ink'> | undefined;
}

/** Reads the theme's cluster paint tokens once per render. */
export function clusterPaint(theme: Theme): ClusterPaint {
  return {
    fill: theme.color('clusterBkg'),
    stroke: theme.outline('clusterBorder'),
    strokeWidth: theme.length('clusterStrokeWidth'),
    radius: theme.number('clusterRadius'),
    text: theme.color('titleColor'),
  };
}

/** Draws a cluster / namespace `<g>` with its `<rect>` outline and `.cluster-label`. */
export function drawCluster(
  w: SvgWriter,
  box: ClusterBox,
  cluster: ClusterPaint,
  o: DrawClusterOptions
): void {
  const fill = o.style?.shape.fill;
  w.open('g', {
    class: o.class,
    'data-id': o.id,
    'data-ast': o.ast,
    'data-color-id': o.slot?.id,
  });
  w.outline('group', 'rect', {
    x: box.x - box.width / 2,
    y: box.y - box.height / 2,
    width: box.width,
    height: box.height,
    rx: cluster.radius || undefined,
    fill: o.slot?.fill ?? cluster.fill,
    stroke: o.slot?.stroke ?? cluster.stroke,
    'stroke-width': cluster.strokeWidth,
    filter: o.filter,
    ...o.style?.shape,
  });
  w.label(o.label, box.title.x, box.title.y, {
    class: 'cluster-label',
    fill: (fill && o.theme?.ink(fill)) || cluster.text,
    ...o.style?.text,
  });
  w.close();
}
