/** Class's outline case (`OUTLINE_CASES`, D302, #340). */
import { classDiagram } from '@mermaid-js/diagram-class';
import type { OutlineCase } from '../outline-cases.ts';

export const outline: OutlineCase = {
  plugin: classDiagram,
  dirs: ['class-diagram'],
  roles: ['node', 'divider', 'group', 'edge', 'label'],
};
