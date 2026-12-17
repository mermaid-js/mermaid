/**
 * Usecase's outline case (`OUTLINE_CASES`, D301, D302, #566, #567): actor glyphs, ovals, rects,
 * notes and JSON frames (`node`), JSON cells (`part`), boundary frames and tabs (`group`),
 * relationship lines (`edge`) and edge-label tags (`label`, D630).
 */
import { usecase } from '@mermaid-js/diagram-usecase';
import type { OutlineCase } from '../outline-cases.ts';

export const outline = {
  plugin: usecase as unknown as OutlineCase['plugin'],
  dirs: ['usecase'],
  roles: ['edge', 'group', 'label', 'node', 'part'],
  // Business marks and icon glyphs stay plain. Only the icon frame is sketched.
  plain: [
    /<path class="usecase-business-marker[^"]*"[^>]*\/>/g,
    /<g class="usecase-actor-icon-symbol usecase-actor-icon-fallback"[^>]*><g [^>]*><rect width="80" height="80" fill="#087ebf" stroke-width="0"\/><text [^>]*>\?<\/text><\/g><\/g>/g,
  ],
} satisfies OutlineCase;
