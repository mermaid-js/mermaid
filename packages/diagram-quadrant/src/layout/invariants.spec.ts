import { describe, expect, it } from 'vitest';
import { layoutQuadrant } from './layout.ts';
import { quadrantLayoutViolations } from './invariants.ts';
import { axis, config, model, point, quadrants } from './fixtures.ts';
import type { QuadrantLayout } from './types.ts';

const full = () =>
  layoutQuadrant(
    model({
      title: 'T',
      quadrants: quadrants(),
      xAxis: axis('x', 'L', 'R'),
      yAxis: axis('y', 'B', 'T'),
      points: [point('A', '0', '0'), point('B', '1', '1'), point('C', '0.3', '0.7')],
    }),
    config({ yAxisPosition: 'right' })
  );

describe('quadrantLayoutViolations', () => {
  it('finds none in a laid-out chart', () => {
    expect(quadrantLayoutViolations(full())).toEqual([]);
  });

  it('reports a NaN', () => {
    const l = full();
    const broken: QuadrantLayout = { ...l, points: [{ ...l.points[0]!, cy: Number.NaN }] };
    expect(quadrantLayoutViolations(broken)).toEqual([
      'layout.points[0].cy is NaN',
      'point pt:A lies outside the square',
    ]);
  });

  it('reports quadrants that do not tile the square', () => {
    const l = full();
    const [q1, ...rest] = l.quadrants;
    const broken: QuadrantLayout = { ...l, quadrants: [{ ...q1!, x: q1!.x + 1 }, ...rest] };
    expect(quadrantLayoutViolations(broken)).toEqual(['quadrant 1 does not tile the square']);
  });

  it('reports a point outside the square', () => {
    const l = full();
    const broken: QuadrantLayout = { ...l, points: [{ ...l.points[0]!, cx: l.points[0]!.cx - 1 }] };
    expect(quadrantLayoutViolations(broken)).toEqual(['point pt:A lies outside the square']);
  });

  it('finds no violations for lone start axis labels', () => {
    const lone = layoutQuadrant(
      model({ xAxis: axis('x', 'Reach'), yAxis: axis('y', 'Engagement') }),
      config()
    );
    expect(quadrantLayoutViolations(lone)).toEqual([]);
  });

  it('reports an axis label with missing or negative wrapWidth', () => {
    const l = full();
    const [first, ...rest] = l.axisLabels;
    const { wrapWidth: _, ...noWrap } = first!.text;
    const missing: QuadrantLayout = {
      ...l,
      axisLabels: [{ ...first!, text: noWrap }, ...rest],
    };
    expect(quadrantLayoutViolations(missing)).toEqual(['axis label ax:x has no wrap width']);

    const negative: QuadrantLayout = {
      ...l,
      axisLabels: [{ ...first!, text: { ...first!.text, wrapWidth: -1 } }, ...rest],
    };
    expect(quadrantLayoutViolations(negative)).toEqual([
      'axis label ax:x has a negative wrap width',
    ]);
  });

  it('reports an axis label wrap span extending outside its axis side', () => {
    const l = full();
    const [xStart, xEnd, yStart, yEnd] = l.axisLabels;
    // Centred x-axis label whose wrapWidth reaches past the left edge of the square.
    const xOut: QuadrantLayout = {
      ...l,
      axisLabels: [
        { ...xStart!, text: { ...xStart!.text, wrapWidth: l.quadrants[1]!.width * 2 } },
        xEnd!,
        yStart!,
        yEnd!,
      ],
    };
    expect(quadrantLayoutViolations(xOut)).toContain(
      'axis label ax:x wrap span lies outside its axis side'
    );

    // Lone start y-axis label whose wrapWidth exceeds the full side height.
    const lone = layoutQuadrant(model({ yAxis: axis('y', 'Engagement') }), config());
    const [onlyY] = lone.axisLabels;
    const yOut: QuadrantLayout = {
      ...lone,
      axisLabels: [
        { ...onlyY!, text: { ...onlyY!.text, wrapWidth: lone.quadrants[1]!.height * 2 + 1 } },
      ],
    };
    expect(quadrantLayoutViolations(yOut)).toEqual([
      'axis label ax:y wrap span lies outside its axis side',
    ]);
  });

  it('reports overlapping axis label wrap spans on the same side', () => {
    const l = full();
    const [xStart, xEnd, yStart, yEnd] = l.axisLabels;
    // Shift xEnd toward xStart while keeping both wrap spans inside the square.
    const xOverlap: QuadrantLayout = {
      ...l,
      axisLabels: [
        xStart!,
        { ...xEnd!, text: { ...xEnd!.text, x: xStart!.text.x + 10 } },
        yStart!,
        yEnd!,
      ],
    };
    expect(quadrantLayoutViolations(xOverlap)).toEqual([
      'axis labels ax:x and ax:x/end wrap spans overlap',
    ]);

    // Shift yEnd toward yStart while keeping both wrap spans inside the square.
    const yOverlap: QuadrantLayout = {
      ...l,
      axisLabels: [
        xStart!,
        xEnd!,
        yStart!,
        { ...yEnd!, text: { ...yEnd!.text, y: yStart!.text.y - 10 } },
      ],
    };
    expect(quadrantLayoutViolations(yOverlap)).toEqual([
      'axis labels ax:y and ax:y/end wrap spans overlap',
    ]);
  });

  it('reports a quadrant label with missing or negative wrapWidth', () => {
    const l = full();
    const [q1, ...rest] = l.quadrants;
    const { wrapWidth: _, ...noWrap } = q1!.text;
    const missing: QuadrantLayout = {
      ...l,
      quadrants: [{ ...q1!, text: noWrap }, ...rest],
    };
    expect(quadrantLayoutViolations(missing)).toEqual(['quadrant 1 label has no wrap width']);

    const negative: QuadrantLayout = {
      ...l,
      quadrants: [{ ...q1!, text: { ...q1!.text, wrapWidth: -1 } }, ...rest],
    };
    expect(quadrantLayoutViolations(negative)).toEqual([
      'quadrant 1 label has a negative wrap width',
    ]);
  });

  it('reports a quadrant label wrap span extending outside its quadrant', () => {
    const l = full();
    const [q1, ...rest] = l.quadrants;
    const tooWide: QuadrantLayout = {
      ...l,
      quadrants: [{ ...q1!, text: { ...q1!.text, wrapWidth: q1!.width + 2 } }, ...rest],
    };
    expect(quadrantLayoutViolations(tooWide)).toEqual([
      'quadrant 1 label wrap span lies outside its quadrant',
    ]);

    const shiftedLeft: QuadrantLayout = {
      ...l,
      quadrants: [{ ...q1!, text: { ...q1!.text, x: q1!.x + 1 } }, ...rest],
    };
    expect(quadrantLayoutViolations(shiftedLeft)).toEqual([
      'quadrant 1 label wrap span lies outside its quadrant',
    ]);
  });
});
