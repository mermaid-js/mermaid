import { defineLoader } from 'vitepress';
import { loadConfigReferenceData, type ConfigReferenceData } from './configSchemaLoader.js';

declare const data: ConfigReferenceData;
export { data };

export default defineLoader({
  watch: ['../../core/schema/config.schema.yaml', '../../*/schema/config.fragment.yaml'],
  load(): ConfigReferenceData {
    return loadConfigReferenceData();
  },
});
