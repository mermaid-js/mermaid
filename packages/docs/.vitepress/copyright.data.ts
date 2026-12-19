import { readFileSync } from 'node:fs';
import { defineLoader } from 'vitepress';

declare const data: string;
export { data };

export default defineLoader({
  watch: ['../../../LICENSE'],
  load() {
    const license = readFileSync(new URL('../../../LICENSE', import.meta.url), 'utf8');
    const notice = license.match(/^Copyright \(c\) (.+)$/im)?.[1];
    if (!notice) throw new Error('Missing copyright notice in LICENSE');
    return '© ' + notice.replace(/^(\d{4}) - (\d{4})/, '$1–$2');
  },
});
