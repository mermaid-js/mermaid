/**
 * Shared cluster / namespace frame paint and drawing (class, ER).
 */
import type { Attrs, CheckedStyle, OutlinePaint, SvgWriter } from '@mermaid-js/core/svg';
import type { Theme } from '@mermaid-js/core/theme';
import type { MeasuredLabel } from '@mermaid-js/core/text';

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
  label: MeasuredLabel,
  attrs: Attrs,
  o?: {
    readonly filter?: ReturnType<Theme['filter']> | undefined;
    readonly style?: CheckedStyle | undefined;
    readonly ink?: ((fill: string) => ReturnType<Theme['ink']>) | undefined;
  }
): void {
  const fill = o?.style?.shape.fill;
  w.open('g', attrs);
  w.outline('group', 'rect', {
    x: box.x - box.width / 2,
    y: box.y - box.height / 2,
    width: box.width,
    height: box.height,
    rx: cluster.radius || undefined,
    fill: cluster.fill,
    stroke: cluster.stroke,
    'stroke-width': cluster.strokeWidth,
    filter: o?.filter,
    ...o?.style?.shape,
  });
  w.label(label, box.title.x, box.title.y, {
    class: 'cluster-label',
    fill: (fill && o.ink?.(fill)) || cluster.text,
    ...o?.style?.text,
  });
  w.close();
}
