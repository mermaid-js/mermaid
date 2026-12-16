import { defineLoader } from 'vitepress';
import { loadPackagePeers, type PackagePeers } from './packagePeersLoader.js';

declare const data: PackagePeers;
export { data };

export default defineLoader({
  watch: ['../../*/package.json'],
  load(): PackagePeers {
    return loadPackagePeers();
  },
});
