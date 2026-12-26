import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../../types.ts';
import { rectOfNodeBounds, segmentBoundsOverlapRect } from '../direction/geometry.ts';
import { anchorLabelsToPolyline } from '../direction/labelAnchoring.ts';
import type * as LabelAnchoring from '../direction/labelAnchoring.ts';
import { cropEdgeEndsToShapes } from '../direction/edgeEndCrop.ts';
import type * as EdgeEndCrop from '../direction/edgeEndCrop.ts';
import type { LayoutData } from '../layoutData.ts';
import { postProcessSwimlaneLayout } from '../postProcessing.ts';
import { internalData } from './internalData.ts';

vi.mock('../direction/labelAnchoring.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof LabelAnchoring>();
  return { ...actual, anchorLabelsToPolyline: vi.fn(actual.anchorLabelsToPolyline) };
});

vi.mock('../direction/edgeEndCrop.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof EdgeEndCrop>();
  return { ...actual, cropEdgeEndsToShapes: vi.fn(actual.cropEdgeEndsToShapes) };
});

/** A labelled edge `A --> B` in one lane, routed on `route`. */
function labelledEdgeLayout(route: Point[]): LayoutData {
  return internalData(
    [
      { id: 'lane', x: 50, y: 50, width: 220, height: 180, isGroup: true },
      { id: 'A', x: 0, y: 0, width: 40, height: 40 },
      { id: 'B', x: 100, y: 100, width: 40, height: 40 },
      { id: 'edge-label-A-B', x: 0, y: 0, width: 70, height: 10, isEdgeLabel: true },
    ],
    [{ id: 'A_B', start: 'A', end: 'B', labelNodeId: 'edge-label-A-B', points: route }]
  );
}

/** Whether the labels are anchored to the routes again after the edge ends are cropped. */
function anchorsLabelsAfterTheCrop(layout: LayoutData): boolean {
  postProcessSwimlaneLayout(layout, 'TB');
  // Without a crop there is nothing to be anchored after.
  expect(cropEdgeEndsToShapes).toHaveBeenCalled();
  const lastAnchoring = Math.max(...vi.mocked(anchorLabelsToPolyline).mock.invocationCallOrder);
  const crop = Math.max(...vi.mocked(cropEdgeEndsToShapes).mock.invocationCallOrder);
  return lastAnchoring > crop;
}

// B's box spans 80..120 on both axes.
const endsOnB = [
  { x: 20, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 100 },
  { x: 80, y: 100 },
];
const runsThroughB = [
  { x: 20, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 100 },
  { x: 110, y: 100 },
  { x: 110, y: 125 },
];

describe('label anchoring after the edge ends are cropped', () => {
  beforeEach(() => {
    vi.mocked(anchorLabelsToPolyline).mockClear();
    vi.mocked(cropEdgeEndsToShapes).mockClear();
  });

  it('leaves the labels where the earlier passes put them when no edge end is cropped', () => {
    expect(anchorsLabelsAfterTheCrop(labelledEdgeLayout(endsOnB))).toBe(false);
  });

  it('anchors the labels to the cropped routes when an edge end is cropped', () => {
    expect(anchorsLabelsAfterTheCrop(labelledEdgeLayout(runsThroughB))).toBe(true);
  });

  it('keeps the labelled detour when the cropped route has no room for its label', () => {
    // The label fits below A. Between A and B the gap is narrower than its width.
    const layout = internalData(
      [
        { id: 'lane', x: 45, y: 0, width: 200, height: 150, isGroup: true },
        { id: 'A', x: 0, y: 0, width: 80, height: 40 },
        { id: 'B', x: 100, y: 0, width: 80, height: 40 },
        { id: 'label', x: 0, y: 40, width: 30, height: 10, isEdgeLabel: true },
      ],
      [
        {
          start: 'A',
          end: 'B',
          labelNodeId: 'label',
          points: [
            { x: -20, y: 20 },
            { x: -20, y: 40 },
            { x: 20, y: 40 },
            { x: 20, y: 0 },
            { x: 60, y: 0 },
          ],
        },
      ]
    );
    postProcessSwimlaneLayout(layout, 'TB');
    const label = rectOfNodeBounds(layout.nodes.find((n) => n.id === 'label')!)!;
    const route = layout.edges[0]!.points!;
    expect(route.some((p, i) => i > 0 && segmentBoundsOverlapRect(route[i - 1]!, p, label))).toBe(
      true
    );
  });
});
