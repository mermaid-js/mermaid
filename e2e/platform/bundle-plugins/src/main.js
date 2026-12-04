// The five optional plugins of the v13 test plan (mermaid-js/mermaid-v13#1636), registered in
// code as an app does it (D585): the extensions with `registerExternalDiagrams`, ELK's layouts
// with `registerLayoutLoaders`, and an icon pack with `registerIconPacks`.
// `window.draw(text)` renders one diagram into `#out`, mounts it and reports what it drew.
import {
  registerExternalDiagrams,
  registerIconPacks,
  registerLayoutLoaders,
  render,
} from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';
import { handDrawn } from '@mermaid-js/plugin-hand-drawn';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';
import { icons } from '@mermaid-js/plugin-icons';
import { math } from '@mermaid-js/plugin-math';

/**
 *  A one-icon `fa` pack, as an app would register a static pack.
 *  CC-BY-4.0, Copyright (c) Fonticons, Inc. - https://fontawesome.com/license/free
 *  https://fontawesome.com/icons/bell?f=classic&s=regular
 */
const faPack = {
  prefix: 'fa',
  icons: {
    bell: {
      body: '<path fill="currentColor" d="M224 0c-17.7 0-32 14.3-32 32v19.2C119 66 64 130.6 64 208v25.4c0 45.4-15.5 89.5-43.8 124.9L5.3 377c-5.8 7.2-6.9 17.1-2.9 25.4S14.8 416 24 416h400c9.2 0 17.6-5.3 21.6-13.6s2.9-18.2-2.9-25.4l-14.9-18.6c-28.3-35.5-43.8-79.6-43.8-125V208c0-77.4-55-142-128-156.8V32c0-17.7-14.3-32-32-32m0 96c61.9 0 112 50.1 112 112v25.4c0 47.9 13.9 94.6 39.7 134.6H72.3c25.8-40 39.7-86.7 39.7-134.6V208c0-61.9 50.1-112 112-112m64 352H160c0 17 6.7 33.3 18.7 45.3S207 512 224 512s33.3-6.7 45.3-18.7S288 465 288 448"/>',
      width: 448,
    },
  },
  width: 512,
  height: 512,
};

async function main() {
  registerLayoutLoaders(elkLayouts);
  registerIconPacks([{ name: 'fa', loader: () => Promise.resolve(faPack) }]);
  await registerExternalDiagrams([handDrawn, htmlLabels, icons, math]);
  document.getElementById('status').textContent = 'ready';
}

let count = 0;
window.draw = async (text) => {
  const out = document.getElementById('out');
  try {
    const result = await render(`d${++count}`, text);
    out.innerHTML = result.svg;
    result.bindFunctions?.(out);
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return {
      ok: true,
      svg: result.svg,
      text: out.querySelector('svg')?.textContent ?? '',
      foreignObjects: out.querySelectorAll('foreignObject').length,
      warnings: result.warnings.map((w) => ({ code: w.code, message: w.message })),
    };
  } catch (error) {
    return { ok: false, error: String(error?.code ?? error), svg: '', text: '', foreignObjects: 0, warnings: [] };
  }
};

main().catch((error) => {
  document.getElementById('status').textContent = `failed: ${String(error)}`;
});
