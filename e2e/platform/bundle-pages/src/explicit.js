// The explicit-registration page (spec #867, D585, D586, D590): the app registers its plugins
// in code with `registerExternalDiagrams`: the fixture diagram package's main export, a lazy
// descriptor; the fixture extension; and `@mermaid-js/plugin-interactions`. There is no Mermaid
// build plugin: the detector sits in this page's scripts, the entry in its own chunk that loads
// on the first `fixturebox` render. `window.draw(id, text)` renders one diagram into `#<id>`
// and binds its callbacks; `click … callback` calls `window.callback`, which records into
// `window.calls`. Callbacks run only under `securityLevel: 'loose'` (#697, D554), which
// `window.loose()` sets.
import { initialize, registerExternalDiagrams, render } from 'mermaid';
import interactions from '@mermaid-js/plugin-interactions';
import box from 'mermaid-fixture-diagram';
import { fixtureMark } from 'mermaid-fixture-extension';

async function main() {
  await registerExternalDiagrams([box, fixtureMark, interactions]);
  document.getElementById('status').textContent = 'ready';
}

window.loose = () => initialize({ securityLevel: 'loose' });

window.calls = [];
window.callback = (...args) => window.calls.push(args);
window.draw = async (id, text) => {
  try {
    const result = await render(`d-${id}`, text);
    const holder = document.createElement('div');
    holder.id = id;
    holder.innerHTML = result.svg;
    document.getElementById('diagrams').append(holder);
    result.bindFunctions?.(holder);
    return { type: result.diagramType, warnings: result.warnings.map((w) => w.code) };
  } catch (error) {
    return { error: error?.code ?? String(error) };
  }
};

main().catch((error) => {
  document.getElementById('status').textContent = `failed: ${String(error)}`;
});
