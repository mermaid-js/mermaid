import { defineLoader } from 'vitepress';
import type { DiagramOption } from './components/setupOptions.js';
import { loadDiagramOptions } from './diagramOptionsLoader.js';

declare const data: DiagramOption[];
export { data };

export default defineLoader({
  watch: ['../../diagram-*/package.json'],
  load(): DiagramOption[] {
    return loadDiagramOptions();
  },
});
