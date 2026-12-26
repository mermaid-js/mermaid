import { defineLoader } from 'vitepress';
import { diagramData } from '../../examples/src/index.ts';

declare const data: number;
export { data };

// Count the groups on All Diagram Examples without shipping their source to the homepage.
export default defineLoader({
  watch: ['../../examples/src/index.ts'],
  load: () => diagramData.length,
});
