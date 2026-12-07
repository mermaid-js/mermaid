import { getConfig } from '../../diagram-api/diagramAPI.js';
import { getEffectiveHtmlLabels } from '../../config.js';
import { log } from '../../logger.js';
import { createText } from '../createText.js';
import fastdom from '../fastdom.js';
import { computeLabelTransform } from '../labelTransform.js';
import utils, { handleUndefinedAttr } from '../../utils.js';
import {
  getLineFunctionsWithOffset,
  markerOffsets,
  markerOffsets2,
} from '../../utils/lineWithOffset.js';
import { insertEdgeStepMarks } from './edgeStepAnimation.js';
import { getSubGraphTitleMargins } from '../../utils/subGraphTitleMargins.js';

import {
  curveBasis,
  curveLinear,
  curveCardinal,
  curveBumpX,
  curveBumpY,
  curveCatmullRom,
  curveMonotoneX,
  curveMonotoneY,
  curveNatural,
  curveStep,
  curveStepAfter,
  curveStepBefore,
  line,
  select,
} from 'd3';
import rough from 'roughjs';
import { resolveEdgeCornerRadius } from '../edgeCornerRadius.js';
import createLabel from './createLabel.js';
import {
  addEdgeMarkers,
  drawsMarginMarkers,
  edgeClassStyles,
  isAnimatedEdge,
} from './edgeMarker.ts';
import { clipOrthogonalEndpointsToNodeOutlines } from './orthogonalEdgeClipping.js';
import { curveKind, isAxisTaggedRoute, markerTrim, routePath } from './routePath.ts';
import { styles2String } from './shapes/handDrawnShapeStyles.js';

/**
 * Resolve the effective curve type for an edge.
 * If edge.curve is a string (e.g. 'rounded', 'linear'), use it directly.
 * Otherwise (undefined, null, or a D3 CurveFactory function), fall back to config.
 * @param {*} edgeCurve - The edge.curve value (string, function, or undefined/null)
 * @returns {string|undefined} - The resolved curve type string
 */
export const resolveEdgeCurveType = (edgeCurve) => {
  return typeof edgeCurve === 'string' ? edgeCurve : getConfig()?.flowchart?.curve;
};

export const edgeLabels = new Map();
export const terminalLabels = new Map();

export const clear = () => {
  edgeLabels.clear();
  terminalLabels.clear();
};

export const hasEdgeLabel = (edge) =>
  Boolean(
    edge.label ||
      edge.startLabelLeft ||
      edge.startLabelRight ||
      edge.endLabelLeft ||
      edge.endLabelRight
  );

export const getLabelStyles = (styleArray) => {
  if (!styleArray) {
    return '';
  }
  if (typeof styleArray === 'string') {
    return styleArray;
  }
  return styleArray.reduce((acc, style) => acc + ';' + style, '');
};

export const insertEdgeLabel = async (elem, edge) => {
  const config = getConfig();
  let useHtmlLabels = getEffectiveHtmlLabels(config);
  const { labelStyles } = styles2String(edge);
  edge.labelStyle = labelStyles;

  // Create outer g, edgeLabel, this will be positioned after graph layout
  const edgeLabel = elem.insert('g').attr('class', 'edgeLabel');

  // Create inner g, label, this will be positioned now for centering the text
  const label = edgeLabel.insert('g').attr('class', 'label').attr('data-id', edge.id);

  const isMarkdown = edge.labelType === 'markdown';
  const markdownWidth = undefined; // Use default width for markdown labels
  const labelElement = await createText(
    elem,
    edge.label,
    {
      style: getLabelStyles(edge.labelStyle),
      useHtmlLabels,
      addSvgBackground: true,
      isNode: false,
      markdown: isMarkdown,
      // Plain text edge labels should auto-wrap, markdown edge labels respect markdownAutoWrap config
      width: isMarkdown ? markdownWidth : undefined,
    },
    config
  );

  label.node().appendChild(labelElement);
  log.info('abc82', edge, edge.labelType);

  // Center the label
  /** @type {DOMRect} */
  let bbox;
  /** @type {DOMRect} */
  let transformBbox;
  if (useHtmlLabels) {
    const div = labelElement.children[0];
    const dv = select(labelElement);
    bbox = await fastdom.measure(() => div.getBoundingClientRect());
    transformBbox = bbox;
    dv.attr('width', bbox.width);
    dv.attr('height', bbox.height);
  } else {
    // For SVG labels, use text element's bbox so the text is centered on the edge
    const textEl = select(labelElement).select('text').node();
    await fastdom.measure(() => {
      bbox = labelElement.getBBox();
      if (textEl && typeof textEl.getBBox === 'function') {
        transformBbox = textEl.getBBox();
      } else {
        transformBbox = bbox;
      }
    });
  }
  label.attr('transform', computeLabelTransform(transformBbox, useHtmlLabels));

  // Make element accessible by id for positioning
  edgeLabels.set(edge.id, edgeLabel);

  // Update the abstract data of the edge with the new information about its width and height
  edge.width = bbox.width;
  edge.height = bbox.height;

  let fo;
  if (edge.startLabelLeft) {
    // Create the actual text element
    const startEdgeLabelLeft = elem.insert('g').attr('class', 'edgeTerminals');
    const inner = startEdgeLabelLeft.insert('g').attr('class', 'inner');
    const startLabelElement = await createLabel(
      inner,
      edge.startLabelLeft,
      getLabelStyles(edge.labelStyle) || '',
      false,
      false
    );
    fo = startLabelElement;
    let slBox = startLabelElement.getBBox();
    if (useHtmlLabels) {
      const div = startLabelElement.children[0];
      const dv = select(startLabelElement);
      slBox = div.getBoundingClientRect();
      dv.attr('width', slBox.width);
      dv.attr('height', slBox.height);
    }
    inner.attr('transform', computeLabelTransform(slBox, useHtmlLabels));
    if (!terminalLabels.get(edge.id)) {
      terminalLabels.set(edge.id, {});
    }
    terminalLabels.get(edge.id).startLeft = startEdgeLabelLeft;
    setTerminalWidth(fo, edge.startLabelLeft, slBox);
    recordTerminalLabelSize(edge, 'startLeft', slBox);
  }
  if (edge.startLabelRight) {
    const startEdgeLabelRight = elem.insert('g').attr('class', 'edgeTerminals');
    const inner = startEdgeLabelRight.insert('g').attr('class', 'inner');
    const startLabelElement = await createLabel(
      inner,
      edge.startLabelRight,
      getLabelStyles(edge.labelStyle) || '',
      false,
      false
    );
    fo = startLabelElement;
    let slBox = startLabelElement.getBBox();
    if (useHtmlLabels) {
      const div = startLabelElement.children[0];
      const dv = select(startLabelElement);
      slBox = div.getBoundingClientRect();
      dv.attr('width', slBox.width);
      dv.attr('height', slBox.height);
    }
    inner.attr('transform', computeLabelTransform(slBox, useHtmlLabels));

    if (!terminalLabels.get(edge.id)) {
      terminalLabels.set(edge.id, {});
    }
    terminalLabels.get(edge.id).startRight = startEdgeLabelRight;
    setTerminalWidth(fo, edge.startLabelRight, slBox);
    recordTerminalLabelSize(edge, 'startRight', slBox);
  }
  if (edge.endLabelLeft) {
    const endEdgeLabelLeft = elem.insert('g').attr('class', 'edgeTerminals');
    const inner = endEdgeLabelLeft.insert('g').attr('class', 'inner');
    const endLabelElement = await createLabel(
      inner,
      edge.endLabelLeft,
      getLabelStyles(edge.labelStyle) || '',
      false,
      false
    );
    fo = endLabelElement;
    let slBox = endLabelElement.getBBox();
    if (useHtmlLabels) {
      const div = endLabelElement.children[0];
      const dv = select(endLabelElement);
      slBox = div.getBoundingClientRect();
      dv.attr('width', slBox.width);
      dv.attr('height', slBox.height);
    }
    inner.attr('transform', computeLabelTransform(slBox, useHtmlLabels));

    if (!terminalLabels.get(edge.id)) {
      terminalLabels.set(edge.id, {});
    }
    terminalLabels.get(edge.id).endLeft = endEdgeLabelLeft;
    setTerminalWidth(fo, edge.endLabelLeft, slBox);
    recordTerminalLabelSize(edge, 'endLeft', slBox);
  }
  if (edge.endLabelRight) {
    const endEdgeLabelRight = elem.insert('g').attr('class', 'edgeTerminals');
    const inner = endEdgeLabelRight.insert('g').attr('class', 'inner');
    const endLabelElement = await createLabel(
      inner,
      edge.endLabelRight,
      getLabelStyles(edge.labelStyle) || '',
      false,
      false
    );
    fo = endLabelElement;
    let slBox = endLabelElement.getBBox();
    if (useHtmlLabels) {
      const div = endLabelElement.children[0];
      const dv = select(endLabelElement);
      slBox = div.getBoundingClientRect();
      dv.attr('width', slBox.width);
      dv.attr('height', slBox.height);
    }
    inner.attr('transform', computeLabelTransform(slBox, useHtmlLabels));

    if (!terminalLabels.get(edge.id)) {
      terminalLabels.set(edge.id, {});
    }
    terminalLabels.get(edge.id).endRight = endEdgeLabelRight;
    setTerminalWidth(fo, edge.endLabelRight, slBox);
    recordTerminalLabelSize(edge, 'endRight', slBox);
  }
  return labelElement;
};

/**
 * Record a terminal label's measured size so a layout can reserve room for it.
 * Every terminal label is centred on its group's origin.
 *
 * @param {any} edge
 * @param {import('../types.js').TerminalLabelKey} key
 * @param {{ width: number, height: number }} box
 */
function recordTerminalLabelSize(edge, key, box) {
  edge.terminalLabelSizes ??= {};
  edge.terminalLabelSizes[key] = { width: box.width, height: box.height };
}

/**
 * @param {any} fo
 * @param {any} value
 * @param {{ width: number, height: number }} box - the measured label
 */
export function setTerminalWidth(fo, value, box) {
  if (getEffectiveHtmlLabels(getConfig()) && fo) {
    // Never smaller than the measured text; a fixed 12px height clipped it (#8329).
    fo.style.width = Math.max(value.length * 9, box.width) + 'px';
    fo.style.height = box.height + 'px';
  }
}

/**
 * Where to put an edge's label along its drawn path.
 */
export const resolveEdgeLabelPosition = (edge, paths) => {
  let x = edge.x;
  let y = edge.y;
  if (paths?.updatedPath) {
    const updatedMid = utils.calcLabelPosition(paths.updatedPath);
    if (paths.originalPath) {
      const originalMid = utils.calcLabelPosition(paths.originalPath);
      x = edge.x + (updatedMid.x - originalMid.x);
      y = edge.y + (updatedMid.y - originalMid.y);
    } else {
      x = updatedMid.x;
      y = updatedMid.y;
    }
    return followDrawnCurve({ x, y }, paths.updatedPath, paths.drawnPath, edge);
  }
  return { x, y };
};

/**
 * Move a label by as much as the drawn curve departs from the route where the label is.
 *
 * The layout places a label on its route, a polyline: dagre puts it on a vertex of its own.
 * A smoothing curve such as `basis` does not pass through the vertices, and at a sharp bend
 * it cuts the corner far from the vertex, so the label would float beside its line.
 * Find the route point nearest the label, find where the drawn curve passes nearest that
 * point, and shift the label towards it. Where the curve follows the route the shift is
 * zero, so a label a layout put beside its line on purpose stays there.
 *
 * The layout kept room for the label where it put it, so the label moves only as far as it
 * must for the curve to cross its middle half; a label of unknown size moves all the way.
 *
 * @param {{ x: number, y: number }} label - where the layout put the label (its centre)
 * @param {{ x: number, y: number }[]} route - the points the curve was drawn through
 * @param {SVGPathElement | undefined} drawnPath - the rendered path, for its geometry
 * @param {{ width?: number, height?: number }} [size] - the label's size
 * @returns {{ x: number, y: number }}
 */
export const followDrawnCurve = (label, route, drawnPath, size) => {
  if (
    !Array.isArray(route) ||
    route.length < 2 ||
    typeof drawnPath?.getTotalLength !== 'function' ||
    typeof drawnPath?.getPointAtLength !== 'function' ||
    !Number.isFinite(label?.x) ||
    !Number.isFinite(label?.y)
  ) {
    return label;
  }
  const onRoute = nearestPointOnPolyline(label, route);
  const onCurve = nearestPointOnPath(onRoute, drawnPath);
  if (!onCurve) {
    return label;
  }
  const shift = { x: onCurve.x - onRoute.x, y: onCurve.y - onRoute.y };
  const t = shiftNeeded(label, onCurve, shift, size);
  return { x: label.x + t * shift.x, y: label.y + t * shift.y };
};

/**
 * The smallest part of `shift` (0..1) after which `target` lies in the middle half of a
 * label of `size` centred on `label`, or 1 when the size is unknown.
 */
function shiftNeeded(label, target, shift, size) {
  const halfWidth = size?.width / 4;
  const halfHeight = size?.height / 4;
  if (!(halfWidth > 0) || !(halfHeight > 0)) {
    return 1;
  }
  const covers = (t) =>
    Math.abs(target.x - (label.x + t * shift.x)) <= halfWidth &&
    Math.abs(target.y - (label.y + t * shift.y)) <= halfHeight;
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    if (covers(i / steps)) {
      return i / steps;
    }
  }
  return 1;
}

/** The point of a polyline nearest to `p`. */
function nearestPointOnPolyline(p, points) {
  let best = points[0];
  let bestDistance = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t =
      lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
    const candidate = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(candidate.x - p.x, candidate.y - p.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = candidate;
    }
  }
  return best;
}

/** The point of a rendered path nearest to `p`: a coarse scan, then a finer one around the best. */
function nearestPointOnPath(p, pathNode) {
  const total = pathNode.getTotalLength();
  if (!Number.isFinite(total) || total <= 0) {
    return undefined;
  }
  const distanceAt = (length) => {
    const q = pathNode.getPointAtLength(length);
    return { q, d: Math.hypot(q.x - p.x, q.y - p.y) };
  };
  const steps = Math.min(200, Math.max(16, Math.ceil(total / 4)));
  let step = total / steps;
  let bestLength = 0;
  let best = distanceAt(0);
  for (let i = 1; i <= steps; i++) {
    const candidate = distanceAt(i * step);
    if (candidate.d < best.d) {
      best = candidate;
      bestLength = i * step;
    }
  }
  while (step > 0.25) {
    step /= 2;
    for (const length of [bestLength - step, bestLength + step]) {
      if (length < 0 || length > total) {
        continue;
      }
      const candidate = distanceAt(length);
      if (candidate.d < best.d) {
        best = candidate;
        bestLength = length;
      }
    }
  }
  return { x: best.q.x, y: best.q.y };
}

export const positionEdgeLabel = (edge, paths) => {
  log.debug('Moving label abc88 ', edge.id, edge.label, edgeLabels.get(edge.id), paths);
  const siteConfig = getConfig();
  const { subGraphTitleTotalMargin } = getSubGraphTitleMargins(siteConfig);
  if (edge.label) {
    const el = edgeLabels.get(edge.id);
    const { x, y } = resolveEdgeLabelPosition(edge, paths);
    log.debug(
      'Moving label ' + edge.label + ' from (',
      edge.x,
      ',',
      edge.y,
      ') to (',
      x,
      ',',
      y,
      ') abc88'
    );
    el.attr('transform', `translate(${x}, ${y + subGraphTitleTotalMargin / 2})`);
  }

  // `path` is still needed below for the terminal-label branches, which only read from it
  // (they do not themselves reposition the main label).
  const path = paths.updatedPath ? paths.updatedPath : paths.originalPath;

  if (edge.startLabelLeft) {
    const el = terminalLabels.get(edge.id).startLeft;
    let x = edge.x;
    let y = edge.y;
    if (path) {
      const pos = utils.calcTerminalLabelPosition(edge.arrowTypeStart ? 10 : 0, 'start_left', path);
      x = pos.x;
      y = pos.y;
    }
    el.attr('transform', `translate(${x}, ${y})`);
  }
  if (edge.startLabelRight) {
    const el = terminalLabels.get(edge.id).startRight;
    let x = edge.x;
    let y = edge.y;
    if (path) {
      const pos = utils.calcTerminalLabelPosition(
        edge.arrowTypeStart ? 10 : 0,
        'start_right',
        path
      );
      x = pos.x;
      y = pos.y;
    }
    el.attr('transform', `translate(${x}, ${y})`);
  }
  if (edge.endLabelLeft) {
    const el = terminalLabels.get(edge.id).endLeft;
    let x = edge.x;
    let y = edge.y;
    if (path) {
      const pos = utils.calcTerminalLabelPosition(edge.arrowTypeEnd ? 10 : 0, 'end_left', path);
      x = pos.x;
      y = pos.y;
    }
    el.attr('transform', `translate(${x}, ${y})`);
  }
  if (edge.endLabelRight) {
    const el = terminalLabels.get(edge.id).endRight;
    let x = edge.x;
    let y = edge.y;
    if (path) {
      const pos = utils.calcTerminalLabelPosition(edge.arrowTypeEnd ? 10 : 0, 'end_right', path);
      x = pos.x;
      y = pos.y;
    }
    el.attr('transform', `translate(${x}, ${y})`);
  }
};

/** Distance below which two coordinates count as the same row or column. */
const AXIS_TOLERANCE = 0.5;
const sharesColumn = (a, b) => Math.abs(a.x - b.x) < AXIS_TOLERANCE;
const sharesRow = (a, b) => Math.abs(a.y - b.y) < AXIS_TOLERANCE;
const coincides = (a, b) => sharesColumn(a, b) && sharesRow(a, b);

/** Whether the shape intersection stays on the axis the layout's final segment ran along. */
function keepsArrivalAxis(originalLast, lastInner, candidate) {
  if (sharesColumn(originalLast, lastInner) && !sharesRow(originalLast, lastInner)) {
    return sharesColumn(candidate, lastInner);
  }
  if (sharesRow(originalLast, lastInner) && !sharesColumn(originalLast, lastInner)) {
    return sharesRow(candidate, lastInner);
  }
  return sharesColumn(candidate, lastInner) || sharesRow(candidate, lastInner);
}

/** The last segment the layout drew into the node, as the point it heads for and where it left. */
function arrivalSegment(originalLast, lastInner, before) {
  return coincides(originalLast, lastInner)
    ? { heading: lastInner, from: before }
    : { heading: originalLast, from: lastInner };
}

/** Whether the segment to the candidate points against the direction the edge was travelling. */
function runsAgainstHeading({ heading, from }, lastInner, candidate) {
  return (
    (heading.x - from.x) * (candidate.x - lastInner.x) +
      (heading.y - from.y) * (candidate.y - lastInner.y) <
    0
  );
}

/** Moves the candidate onto the row or column the arriving segment ran along. */
function snapToArrivalAxis({ heading, from }, lastInner, candidate) {
  if (sharesRow(heading, from) && !sharesColumn(heading, from)) {
    return { x: candidate.x, y: lastInner.y };
  }
  if (sharesColumn(heading, from) && !sharesRow(heading, from)) {
    return { x: lastInner.x, y: candidate.y };
  }
  return candidate;
}

/** Picks the point where a swimlane edge docks on its head shape, on the axis it arrived on. */
function dockFinalPoint(originalLast, lastInner, before, candidate) {
  const wasOrthogonal = sharesColumn(originalLast, lastInner) || sharesRow(originalLast, lastInner);
  if (wasOrthogonal && !keepsArrivalAxis(originalLast, lastInner, candidate)) {
    return originalLast;
  }
  const arrival = arrivalSegment(originalLast, lastInner, before);
  if (runsAgainstHeading(arrival, lastInner, candidate)) {
    return lastInner;
  }
  return snapToArrivalAxis(arrival, lastInner, candidate);
}

/** The arrowhead's pull-back for a marker type; a type the table does not own pulls back nothing. */
function markerPullBack(arrowType) {
  const offset = Object.hasOwn(markerOffsets, arrowType) ? markerOffsets[arrowType] : 0;
  return Number.isFinite(offset) ? offset : 0;
}

/**
 * The point a swimlane edge ends on after its last bend, or `undefined` when it ends on the bend.
 * A final segment that continues straight on and is shorter than the arrowhead's pull-back
 * would be drawn backwards, so it is dropped. A stub that turns into the node keeps the layout's
 * end, because the arrowhead must point at the node it enters.
 */
function finalDockPoint({ originalLast, lastInner, newLast, minLength }) {
  const turned = !coincides(originalLast, lastInner);
  const length = Math.hypot(newLast.x - lastInner.x, newLast.y - lastInner.y);
  if (length >= Math.max(AXIS_TOLERANCE, minLength)) {
    return newLast;
  }
  return turned && length >= AXIS_TOLERANCE ? originalLast : undefined;
}

// Swimlanes-only helper, kept module-private: it self-gates to `-to-label` edges
// (the swimlanes edge-label waypoint mechanism) and is called only from insertEdge's
// `layout === 'swimlane'` branch, so it is a no-op for every other layout.
const orthogonalizeToLabelClippedPoints = (edge, points) => {
  if (!edge?.isLabelEdge || !edge?.id?.endsWith('-to-label') || !Array.isArray(points)) {
    return points;
  }

  if (points.length !== 2) {
    return points;
  }

  const [start, end] = points;
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);

  if (dx < 1e-3 || dy < 1e-3) {
    return points;
  }

  if (dy >= dx) {
    return [start, { x: start.x, y: end.y }, end];
  }

  return [start, { x: end.x, y: start.y }, end];
};

const outsideNode = (node, point) => {
  const x = node.x;
  const y = node.y;
  const dx = Math.abs(point.x - x);
  const dy = Math.abs(point.y - y);
  const w = node.width / 2;
  const h = node.height / 2;
  return dx >= w || dy >= h;
};

export const intersection = (node, outsidePoint, insidePoint) => {
  log.debug(`intersection calc abc89:
  outsidePoint: ${JSON.stringify(outsidePoint)}
  insidePoint : ${JSON.stringify(insidePoint)}
  node        : x:${node.x} y:${node.y} w:${node.width} h:${node.height}`);
  const x = node.x;
  const y = node.y;

  const dx = Math.abs(x - insidePoint.x);
  const w = node.width / 2;
  let r = insidePoint.x < outsidePoint.x ? w - dx : w + dx;
  const h = node.height / 2;

  const Q = Math.abs(outsidePoint.y - insidePoint.y);
  const R = Math.abs(outsidePoint.x - insidePoint.x);

  if (Math.abs(y - outsidePoint.y) * w > Math.abs(x - outsidePoint.x) * h) {
    // Intersection is top or bottom of rect.
    let q = insidePoint.y < outsidePoint.y ? outsidePoint.y - h - y : y - h - outsidePoint.y;
    r = (R * q) / Q;
    const res = {
      x: insidePoint.x < outsidePoint.x ? insidePoint.x + r : insidePoint.x - R + r,
      y: insidePoint.y < outsidePoint.y ? insidePoint.y + Q - q : insidePoint.y - Q + q,
    };

    if (r === 0) {
      res.x = outsidePoint.x;
      res.y = outsidePoint.y;
    }
    if (R === 0) {
      res.x = outsidePoint.x;
    }
    if (Q === 0) {
      res.y = outsidePoint.y;
    }

    log.debug(`abc89 top/bottom calc, Q ${Q}, q ${q}, R ${R}, r ${r}`, res);

    return res;
  } else {
    // Intersection on sides of rect
    if (insidePoint.x < outsidePoint.x) {
      r = outsidePoint.x - w - x;
    } else {
      r = x - w - outsidePoint.x;
    }
    let q = (Q * r) / R;
    let _x = insidePoint.x < outsidePoint.x ? insidePoint.x + R - r : insidePoint.x - R + r;
    let _y = insidePoint.y < outsidePoint.y ? insidePoint.y + q : insidePoint.y - q;
    log.debug(`sides calc abc89, Q ${Q}, q ${q}, R ${R}, r ${r}`, { _x, _y });
    if (r === 0) {
      _x = outsidePoint.x;
      _y = outsidePoint.y;
    }
    if (R === 0) {
      _x = outsidePoint.x;
    }
    if (Q === 0) {
      _y = outsidePoint.y;
    }

    return { x: _x, y: _y };
  }
};

const cutPathAtIntersect = (_points, boundaryNode) => {
  log.warn('abc88 cutPathAtIntersect', _points, boundaryNode);
  let points = [];
  let lastPointOutside = _points[0];
  let isInside = false;
  _points.forEach((point) => {
    log.info('abc88 checking point', point, boundaryNode);

    if (!outsideNode(boundaryNode, point) && !isInside) {
      const inter = intersection(boundaryNode, lastPointOutside, point);
      log.debug('abc88 inside', point, lastPointOutside, inter);
      log.debug('abc88 intersection', inter, boundaryNode);

      let pointPresent = false;
      points.forEach((p) => {
        pointPresent = pointPresent || (p.x === inter.x && p.y === inter.y);
      });

      if (!points.some((e) => e.x === inter.x && e.y === inter.y)) {
        points.push(inter);
      } else {
        log.warn('abc88 no intersect', inter, points);
      }
      isInside = true;
    } else {
      log.warn('abc88 outside', point, lastPointOutside);
      lastPointOutside = point;
      if (!isInside) {
        points.push(point);
      }
    }
  });
  log.debug('returning points', points);
  return points;
};

function extractCornerPoints(points) {
  const cornerPoints = [];
  const cornerPointPositions = [];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    if (
      prev.x === curr.x &&
      curr.y === next.y &&
      Math.abs(curr.x - next.x) > 5 &&
      Math.abs(curr.y - prev.y) > 5
    ) {
      cornerPoints.push(curr);
      cornerPointPositions.push(i);
    } else if (
      prev.y === curr.y &&
      curr.x === next.x &&
      Math.abs(curr.x - prev.x) > 5 &&
      Math.abs(curr.y - next.y) > 5
    ) {
      cornerPoints.push(curr);
      cornerPointPositions.push(i);
    }
  }
  return { cornerPoints, cornerPointPositions };
}

const findAdjacentPoint = function (pointA, pointB, distance) {
  const xDiff = pointB.x - pointA.x;
  const yDiff = pointB.y - pointA.y;
  const length = Math.sqrt(xDiff * xDiff + yDiff * yDiff);
  const ratio = distance / length;
  return { x: pointB.x - ratio * xDiff, y: pointB.y - ratio * yDiff };
};

const fixCorners = function (lineData) {
  const { cornerPointPositions } = extractCornerPoints(lineData);
  const newLineData = [];
  for (let i = 0; i < lineData.length; i++) {
    if (cornerPointPositions.includes(i)) {
      const prevPoint = lineData[i - 1];
      const nextPoint = lineData[i + 1];
      const cornerPoint = lineData[i];

      const newPrevPoint = findAdjacentPoint(prevPoint, cornerPoint, 5);
      const newNextPoint = findAdjacentPoint(nextPoint, cornerPoint, 5);

      const xDiff = newNextPoint.x - newPrevPoint.x;
      const yDiff = newNextPoint.y - newPrevPoint.y;
      newLineData.push(newPrevPoint);

      const a = Math.sqrt(2) * 2;
      let newCornerPoint = { x: cornerPoint.x, y: cornerPoint.y };
      if (Math.abs(nextPoint.x - prevPoint.x) > 10 && Math.abs(nextPoint.y - prevPoint.y) >= 10) {
        log.debug(
          'Corner point fixing',
          Math.abs(nextPoint.x - prevPoint.x),
          Math.abs(nextPoint.y - prevPoint.y)
        );
        const r = 5;
        if (cornerPoint.x === newPrevPoint.x) {
          newCornerPoint = {
            x: xDiff < 0 ? newPrevPoint.x - r + a : newPrevPoint.x + r - a,
            y: yDiff < 0 ? newPrevPoint.y - a : newPrevPoint.y + a,
          };
        } else {
          newCornerPoint = {
            x: xDiff < 0 ? newPrevPoint.x - a : newPrevPoint.x + a,
            y: yDiff < 0 ? newPrevPoint.y - r + a : newPrevPoint.y + r - a,
          };
        }
      } else {
        log.debug(
          'Corner point skipping fixing',
          Math.abs(nextPoint.x - prevPoint.x),
          Math.abs(nextPoint.y - prevPoint.y)
        );
      }
      newLineData.push(newCornerPoint, newNextPoint);
    } else {
      newLineData.push(lineData[i]);
    }
  }
  return newLineData;
};

const generateDashArray = (len, oValueS, oValueE) => {
  const middleLength = len - oValueS - oValueE;
  const dashLength = 2; // Length of each dash
  const gapLength = 2; // Length of each gap
  const dashGapPairLength = dashLength + gapLength;

  // Calculate number of complete dash-gap pairs that can fit.
  // Clamp to a non-negative, finite integer: a short edge (len < the combined
  // marker offsets) makes this negative, and a degenerate path makes
  // getTotalLength() return NaN — either would throw "RangeError: Invalid array
  // length" from Array(numberOfPairs) below.
  const rawPairs = Math.floor(middleLength / dashGapPairLength);
  const numberOfPairs = Number.isFinite(rawPairs) ? Math.max(0, rawPairs) : 0;

  // Generate the middle pattern array
  const middlePattern = Array(numberOfPairs).fill(`${dashLength} ${gapLength}`).join(' ');

  // Combine all parts
  const dashArray = `0 ${oValueS} ${middlePattern} ${oValueE}`;

  return dashArray;
};

export const insertEdge = function (
  elem,
  edge,
  clusterDb,
  diagramType,
  startNode,
  endNode,
  diagramId,
  skipIntersect = false,
  layoutAlgorithm = undefined
) {
  if (!diagramId) {
    throw new Error(
      `insertEdge: missing diagramId for edge "${edge.id}" — edge IDs require a diagram prefix for uniqueness`
    );
  }
  const { handDrawnSeed, layout: configuredLayout } = getConfig();
  const layout = layoutAlgorithm ?? configuredLayout;
  let points = edge.points;
  let pointsHasChanged = false;
  const tail = startNode;
  var head = endNode;
  const classStyles = edgeClassStyles(edge);

  // A layout that hands over axis-tagged route points has placed the ends itself, so the
  // route is drawn as given by `routePath` and is not clipped at all. This is chosen by the
  // data, not the layout name.
  const axisRoute = isAxisTaggedRoute(points);

  // Specialized clipping is selected by edge metadata rather than layout name so any orthogonal
  // router can preserve its bends. Exactly one policy runs; clipping twice destroys owned ports.
  if (!axisRoute && edge.portClipping === 'outline-orthogonal' && !skipIntersect) {
    points = clipOrthogonalEndpointsToNodeOutlines(points, tail, head);
  } else if (!axisRoute && layout === 'swimlane') {
    // Edge endpoint clipping. The swimlanes layout produces orthogonal edges whose
    // axis-aligned entry/exit segments must be preserved, so it uses a dedicated
    // boundary-clipping path. Every other layout (dagre, ELK, …) keeps the original
    // clipping below, so their edge ports are unaffected by swimlanes.
    if (
      !skipIntersect &&
      head.intersect &&
      tail.intersect &&
      Array.isArray(points) &&
      points.length >= 2
    ) {
      if (points.length === 2) {
        // A straight edge clips each end against the shape it leaves or enters. An
        // axis-aligned one is a port, possibly offset from the node centre: each shape is
        // asked about its own end so sibling ports stay parallel. A slanted one has no
        // port, so each shape is asked about the far end to pick the face it faces.
        const [first, last] = points;
        points =
          sharesColumn(first, last) || sharesRow(first, last)
            ? [tail.intersect(first), head.intersect(last)]
            : [tail.intersect(last), head.intersect(first)];
      } else {
        // For multi-segment paths, keep the inner bend points and just adjust the entry/exit
        // segments near the nodes.
        const innerPoints = points.slice(1, -1);
        const firstInner = innerPoints[0];
        const lastInner = innerPoints[innerPoints.length - 1];
        const newFirst = tail.intersect(firstInner);

        const originalLast = points[points.length - 1];
        const candidateLast = head.intersect(lastInner);
        const before = innerPoints.at(-2) ?? points[0];
        const newLast = dockFinalPoint(originalLast, lastInner, before, candidateLast);

        const finalPoint = finalDockPoint({
          originalLast,
          lastInner,
          newLast,
          minLength: markerPullBack(edge.arrowTypeEnd),
        });
        const firstIsDuplicate =
          Math.abs(newFirst.x - firstInner.x) < AXIS_TOLERANCE &&
          Math.abs(newFirst.y - firstInner.y) < AXIS_TOLERANCE;

        const startPoints = firstIsDuplicate ? [] : [newFirst];
        const endPoints = finalPoint ? [finalPoint] : [];

        points = [...startPoints, ...innerPoints, ...endPoints];
      }
    }
    points = orthogonalizeToLabelClippedPoints(edge, points);
  } else if (!axisRoute && head.intersect && tail.intersect && !skipIntersect) {
    // Original clipping for layouts that do not own their final boundary ports.
    points = points.slice(1, edge.points.length - 1);
    points.unshift(tail.intersect(points[0]));
    points.push(head.intersect(points[points.length - 1]));
  }
  const pointsStr = btoa(JSON.stringify(points));
  if (edge.toCluster && !axisRoute) {
    log.info('to cluster abc88', clusterDb.get(edge.toCluster));
    points = cutPathAtIntersect(edge.points, clusterDb.get(edge.toCluster).node);

    pointsHasChanged = true;
  }

  if (edge.fromCluster && !axisRoute) {
    log.debug(
      'from cluster abc88',
      clusterDb.get(edge.fromCluster),
      JSON.stringify(points, null, 2)
    );
    points = cutPathAtIntersect(points.reverse(), clusterDb.get(edge.fromCluster).node).reverse();

    pointsHasChanged = true;
  }

  let lineData = points.filter((p) => !Number.isNaN(p.y));
  // Resolve curve type: use edge.curve if it's a string, otherwise fall back to config default
  const edgeCurveType = resolveEdgeCurveType(edge.curve);
  // Routers can opt out when their points already encode every terminal and corner invariant;
  // an axis-tagged route always does.
  if (edgeCurveType !== 'rounded' && !axisRoute && !edge.skipCornerFix) {
    lineData = fixCorners(lineData);
  }
  let curve = curveLinear;
  switch (edgeCurveType) {
    case 'linear':
      curve = curveLinear;
      break;
    case 'basis':
      curve = curveBasis;
      break;
    case 'cardinal':
      curve = curveCardinal;
      break;
    case 'bumpX':
      curve = curveBumpX;
      break;
    case 'bumpY':
      curve = curveBumpY;
      break;
    case 'catmullRom':
      curve = curveCatmullRom;
      break;
    case 'monotoneX':
      curve = curveMonotoneX;
      break;
    case 'monotoneY':
      curve = curveMonotoneY;
      break;
    case 'natural':
      curve = curveNatural;
      break;
    case 'step':
      curve = curveStep;
      break;
    case 'stepAfter':
      curve = curveStepAfter;
      break;
    case 'stepBefore':
      curve = curveStepBefore;
      break;
    case 'rounded':
      curve = curveLinear;
      break;
    default:
      curve = curveBasis;
  }

  const { x, y } = getLineFunctionsWithOffset(edge);
  const lineFunction = line().x(x).y(y).curve(curve);

  let strokeClasses;
  switch (edge.thickness) {
    case 'normal':
      strokeClasses = 'edge-thickness-normal';
      break;
    case 'thick':
      strokeClasses = 'edge-thickness-thick';
      break;
    case 'invisible':
      strokeClasses = 'edge-thickness-invisible';
      break;
    default:
      strokeClasses = 'edge-thickness-normal';
  }
  switch (edge.pattern) {
    case 'solid':
      strokeClasses += ' edge-pattern-solid';
      break;
    case 'dotted':
      strokeClasses += ' edge-pattern-dotted';
      break;
    case 'dashed':
      strokeClasses += ' edge-pattern-dashed';
      break;
    default:
      strokeClasses += ' edge-pattern-solid';
  }
  let svgPath;
  let linePath = axisRoute
    ? routePath(
        lineData,
        curveKind(edgeCurveType),
        markerTrim(edge.arrowTypeStart),
        markerTrim(edge.arrowTypeEnd)
      ).d
    : edgeCurveType === 'rounded'
      ? generateRoundedPath(
          applyMarkerOffsetsToPoints(lineData, edge),
          // Resolve here instead of in a layout so rounded rendering stays generic.
          resolveEdgeCornerRadius(edge.cornerRadius)
        )
      : lineFunction(lineData);
  const edgeStyles = Array.isArray(edge.style) ? edge.style : [edge.style];
  let strokeColor = edgeStyles.find((style) => style?.startsWith('stroke:'));

  let animationClass = '';
  if (edge.animate) {
    animationClass = 'edge-animation-fast';
  }
  if (edge.animation) {
    animationClass = 'edge-animation-' + edge.animation;
  }

  let animatedEdge = false;
  if (edge.look === 'handDrawn') {
    const rc = rough.svg(elem);
    Object.assign([], lineData);

    const svgPathNode = rc.path(linePath, {
      roughness: 0.3,
      seed: handDrawnSeed,
    });

    strokeClasses += ' transition';

    svgPath = select(svgPathNode)
      .select('path')
      .attr('id', `${diagramId}-${edge.id}`)
      .attr(
        'class',
        ' ' +
          strokeClasses +
          (edge.classes ? ' ' + edge.classes : '') +
          (animationClass ? ' ' + animationClass : '')
      )
      .attr('style', edgeStyles ? edgeStyles.reduce((acc, style) => acc + ';' + style, '') : '');
    let d = svgPath.attr('d');
    svgPath.attr('d', d);
    elem.node().appendChild(svgPath.node());
  } else {
    const stylesFromClasses = classStyles.join(';');
    const styles = edgeStyles ? edgeStyles.reduce((acc, style) => acc + style + ';', '') : '';

    const pathStyle =
      (stylesFromClasses ? stylesFromClasses + ';' + styles + ';' : styles) +
      ';' +
      (edgeStyles ? edgeStyles.reduce((acc, style) => acc + ';' + style, '') : '');
    svgPath = elem
      .append('path')
      .attr('d', linePath)
      .attr('id', `${diagramId}-${edge.id}`)
      .attr(
        'class',
        ' ' +
          strokeClasses +
          (edge.classes ? ' ' + edge.classes : '') +
          (animationClass ? ' ' + animationClass : '')
      )
      .attr('style', pathStyle);

    //eslint-disable-next-line @typescript-eslint/prefer-regexp-exec
    strokeColor = pathStyle.match(/stroke:([^;]+)/)?.[1];

    // Possible fix to remove eslint-disable-next-line
    //strokeColor = /stroke:([^;]+)/.exec(pathStyle)?.[1];

    animatedEdge = isAnimatedEdge(edge);
    const pathNode = svgPath.node();
    const len = typeof pathNode.getTotalLength === 'function' ? pathNode.getTotalLength() : 0;
    const oValueS = markerOffsets2[edge.arrowTypeStart] || 0;
    const oValueE = markerOffsets2[edge.arrowTypeEnd] || 0;

    if (edge.look === 'neo' && !animatedEdge) {
      const dashArray =
        edge.pattern === 'dotted' || edge.pattern === 'dashed'
          ? generateDashArray(len, oValueS, oValueE)
          : `0 ${oValueS} ${len - oValueS - oValueE} ${oValueE}`;

      // No offset needed because we already start with a zero-length dash that effectively sets us up for a gap at the start.
      const mOffset = `stroke-dasharray: ${dashArray}; stroke-dashoffset: 0;`;
      svgPath.attr('style', mOffset + svgPath.attr('style'));
    }
  }

  // MC Special
  svgPath.attr('data-edge', true);
  svgPath.attr('data-et', 'edge');
  svgPath.attr('data-id', edge.id);
  svgPath.attr('data-points', pointsStr);
  // Add data attributes for neo look support
  svgPath.attr('data-look', handleUndefinedAttr(edge.look));
  if (edge.step !== undefined) {
    const { themeVariables } = getConfig();
    const stepColor = strokeColor ?? themeVariables?.lineColor;
    insertEdgeStepMarks(elem, edge, linePath, diagramId, {
      points: lineData,
      pathNode: svgPath.node(),
      color: stepColor,
      textColors: [themeVariables?.background, themeVariables?.primaryTextColor],
    });
  }
  // DEBUG code, adds a red circle at each edge coordinate
  // cornerPoints.forEach((point) => {
  //   elem
  //     .append('circle')
  //     .style('stroke', 'blue')
  //     .style('fill', 'blue')
  //     .attr('r', 3)
  //     .attr('cx', point.x)
  //     .attr('cy', point.y);
  // });
  if (edge.showPoints) {
    lineData.forEach((point) => {
      elem
        .append('circle')
        .style('stroke', 'red')
        .style('fill', 'red')
        .attr('r', 1)
        .attr('cx', point.x)
        .attr('cy', point.y);
    });
  }
  // lineData.forEach((point) => {
  //   elem
  //     .append('circle')
  //     .style('stroke', 'red')
  //     .style('fill', 'red')
  //     .attr('r', 1)
  //     .attr('cx', point.x)
  //     .attr('cy', point.y);
  // });

  let url = '';
  if (getConfig().flowchart.arrowMarkerAbsolute || getConfig().state.arrowMarkerAbsolute) {
    url =
      window.location.protocol +
      '//' +
      window.location.host +
      window.location.pathname +
      window.location.search;
    url = url.replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }
  log.info('arrowTypeStart', edge.arrowTypeStart);
  log.info('arrowTypeEnd', edge.arrowTypeEnd);

  const useMargin = drawsMarginMarkers(edge);
  addEdgeMarkers(svgPath, edge, url, diagramId, diagramType, useMargin, strokeColor);
  const midIndex = Math.floor(points.length / 2);
  const point = points[midIndex];
  if (!utils.isLabelCoordinateInPath(point, svgPath.attr('d'))) {
    pointsHasChanged = true;
  }

  let paths = {};
  if (pointsHasChanged) {
    paths.updatedPath = points;
  }
  paths.originalPath = edge.points;
  // The label is placed on what is drawn, which a smoothing curve can move off the points.
  paths.drawnPath = svgPath.node();
  return paths;
};

/**
 * Generates SVG path data with rounded corners from an array of points.
 * @param {Array} points - Array of points in the format [{x: Number, y: Number}, ...]
 * @param {Number} radius - The radius of the rounded corners
 * @returns {String} - SVG path data string
 */
export function generateRoundedPath(points, radius) {
  if (points.length < 2) {
    return '';
  }

  let path = '';
  const size = points.length;
  const epsilon = 1e-5;

  for (let i = 0; i < size; i++) {
    const currPoint = points[i];
    const prevPoint = points[i - 1];
    const nextPoint = points[i + 1];

    if (i === 0) {
      // Move to the first point
      path += `M${currPoint.x},${currPoint.y}`;
    } else if (i === size - 1) {
      // Last point, draw a straight line to the final point
      path += `L${currPoint.x},${currPoint.y}`;
    } else {
      // Calculate vectors for incoming and outgoing segments
      const dx1 = currPoint.x - prevPoint.x;
      const dy1 = currPoint.y - prevPoint.y;
      const dx2 = nextPoint.x - currPoint.x;
      const dy2 = nextPoint.y - currPoint.y;

      const len1 = Math.hypot(dx1, dy1);
      const len2 = Math.hypot(dx2, dy2);

      // Prevent division by zero
      if (len1 < epsilon || len2 < epsilon) {
        path += `L${currPoint.x},${currPoint.y}`;
        continue;
      }

      // Normalize the vectors
      const nx1 = dx1 / len1;
      const ny1 = dy1 / len1;
      const nx2 = dx2 / len2;
      const ny2 = dy2 / len2;

      // Calculate the angle between the vectors
      const dot = nx1 * nx2 + ny1 * ny2;
      // Clamp the dot product to avoid numerical issues with acos
      const clampedDot = Math.max(-1, Math.min(1, dot));
      const angle = Math.acos(clampedDot);

      // Skip rounding if the angle is too small or too close to 180 degrees
      if (angle < epsilon || Math.abs(Math.PI - angle) < epsilon) {
        path += `L${currPoint.x},${currPoint.y}`;
        continue;
      }

      // Calculate the distance to offset the control point
      const cutLen = Math.min(radius / Math.sin(angle / 2), len1 / 2, len2 / 2);

      // Calculate the start and end points of the curve
      const startX = currPoint.x - nx1 * cutLen;
      const startY = currPoint.y - ny1 * cutLen;
      const endX = currPoint.x + nx2 * cutLen;
      const endY = currPoint.y + ny2 * cutLen;

      // Draw the line to the start of the curve
      path += `L${startX},${startY}`;

      // Draw the quadratic Bezier curve
      path += `Q${currPoint.x},${currPoint.y} ${endX},${endY}`;
    }
  }

  return path;
}
// Helper function to calculate delta and angle between two points
function calculateDeltaAndAngle(point1, point2) {
  if (!point1 || !point2) {
    return { angle: 0, deltaX: 0, deltaY: 0 };
  }
  const deltaX = point2.x - point1.x;
  const deltaY = point2.y - point1.y;
  const angle = Math.atan2(deltaY, deltaX);
  return { angle, deltaX, deltaY };
}

// Function to adjust the first and last points of the points array
export function applyMarkerOffsetsToPoints(points, edge) {
  // Copy the points array to avoid mutating the original data
  const newPoints = points.map((point) => ({ ...point }));

  // Handle the first point (start of the edge)
  if (points.length >= 2 && markerOffsets[edge.arrowTypeStart]) {
    const offsetValue = markerOffsets[edge.arrowTypeStart];

    const point1 = points[0];
    const point2 = points[1];

    const { angle } = calculateDeltaAndAngle(point1, point2);

    const offsetX = offsetValue * Math.cos(angle);
    const offsetY = offsetValue * Math.sin(angle);

    newPoints[0].x = point1.x + offsetX;
    newPoints[0].y = point1.y + offsetY;
  }

  // Handle the last point (end of the edge)
  const n = points.length;
  if (n >= 2 && markerOffsets[edge.arrowTypeEnd]) {
    const offsetValue = markerOffsets[edge.arrowTypeEnd];

    const point1 = points[n - 1];
    const point2 = points[n - 2];

    const { angle } = calculateDeltaAndAngle(point2, point1);

    const offsetX = offsetValue * Math.cos(angle);
    const offsetY = offsetValue * Math.sin(angle);

    newPoints[n - 1].x = point1.x - offsetX;
    newPoints[n - 1].y = point1.y - offsetY;
  }

  return newPoints;
}
