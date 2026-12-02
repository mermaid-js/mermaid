/**
 * What gitGraph's capture holds for the model specs beyond its corpora (#1611,
 * `capture/sources.ts`): `config-parity.spec.ts`'s cases, and v12's verdict and model of every
 * source that sets `mainBranchName` or `mainBranchOrder` (and of each case) under that config as
 * the site config (`config-parity.ts`).
 */
import type { CaptureSettingRule } from '../capture/capture.ts';
import type { ModelCapture } from '../capture/sources.ts';
import type { Setting } from '../capture/format.ts';
import type { Oracle } from '../oracle.ts';
import type { CorpusItem } from '../types.ts';
import { CONFIG_CASES, configSetting, itemConfig, settingConfig } from './config-parity.ts';

export const modelCapture: ModelCapture = {
  items: () => Promise.resolve(CONFIG_CASES.map(([item]) => item)),
  settings: [
    {
      of(item: CorpusItem): ReturnType<CaptureSettingRule['of']> {
        const config = itemConfig(item);
        return config && configSetting(config);
      },
      oracle(setting: Setting, oracle: Oracle): Promise<Oracle> {
        const gitGraph = settingConfig(setting);
        return Promise.resolve({
          ...oracle,
          parse: (text, config) => oracle.parse(text, { ...config, gitGraph }),
        });
      },
    },
  ],
};
