import { describe, expect, it } from 'vitest';
import { cellMeasurer } from '@mermaid-js/core/ascii';
import { cellProfile } from '@mermaid-js/core/layout';
import {
  selfLaidOut,
  testConfig,
  testRenderContext,
  testTheme,
} from '@mermaid-js/shared/testing/test-context';
import { bowtieFixture } from './bowtie.fixtures.ts';
import { layoutBowtie } from './layout.ts';
import { parseBowtie } from './parser/index.ts';

describe('Bowtie layout unit profiles (ADR-13, D108)', () => {
  it.each(['notification', 'independent'] as const)(
    'lays out %s in compact cells while preserving nodes and paths',
    async (fixture) => {
      const { model, diagnostics } = parseBowtie(bowtieFixture(fixture));
      expect(diagnostics).toEqual([]);
      const config = testConfig('bowtie');
      const context = testRenderContext(config, await testTheme(config), {
        warn: () => {},
        layout: selfLaidOut('bowtie'),
        measurer: cellMeasurer,
      });
      // The same measurer isolates the unit profile from differences in glyph measurements.
      const pixelSpacing = layoutBowtie(model, context);
      const cells = layoutBowtie(model, { ...context, units: cellProfile() });
      expect(cells.width).toBeLessThan(pixelSpacing.width / 4);
      expect(cells.height).toBeLessThan(pixelSpacing.height / 4);
      expect(cells.boxes.map((box) => box.node.id)).toEqual(
        pixelSpacing.boxes.map((box) => box.node.id)
      );
      expect(cells.links.map((link) => [link.from.node.id, link.to.node.id])).toEqual(
        pixelSpacing.links.map((link) => [link.from.node.id, link.to.node.id])
      );
      for (const box of cells.boxes) {
        expect(box.width).toBeGreaterThanOrEqual(box.label.width);
        expect(box.height).toBeGreaterThanOrEqual(box.label.height + box.heading.height);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(cells.width);
        expect(box.y + box.height).toBeLessThanOrEqual(cells.height);
      }
    }
  );
});
