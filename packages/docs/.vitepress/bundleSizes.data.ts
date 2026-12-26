import { defineLoader } from 'vitepress';
import { loadBundleSizes, type BundleSizesData } from './bundleSizesLoader.js';

declare const data: BundleSizesData;
export { data };

export default defineLoader({
  watch: ['../../plugin-*/src/index.ts', '../../layout-*/src/index.ts'],
  async load(): Promise<BundleSizesData> {
    return loadBundleSizes();
  },
});
