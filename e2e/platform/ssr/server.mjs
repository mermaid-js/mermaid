// Node SSR app (spec #218, T4; D585, D589, D590): an HTTP server that renders diagrams to SVG
// on the server. Installing a plugin does not enable it: `await autoload(mermaid)` from
// @mermaid-js/plugin-autoload registers the fixture diagram and extension,
// @mermaid-js/layout-elk and @mermaid-js/plugin-hand-drawn, which this app's package.json
// declares. AUTOLOAD=off skips that call, so the installed plugins stay unregistered.
// Prints `listening <origin>` once it accepts requests (PORT, default a free port).
import { createServer } from 'node:http';
import mermaid from 'mermaid';
import { autoload } from '@mermaid-js/plugin-autoload';

mermaid.initialize({ deterministic: true });
const autoloaded = process.env.AUTOLOAD === 'off' ? [] : await autoload(mermaid);

const DIAGRAMS = {
  fixture: 'fixturebox from the server',
  flowchart: 'flowchart LR\n  A --> B\n',
  // Laid out by @mermaid-js/layout-elk (its `layout` manifest); its two edges cross, so the
  // package's extension draws a lineHops arc.
  elk: '---\nconfig:\n  layout: elk\n---\nflowchart TD\n  A --> C\n  A --> D\n  B --> C\n  B --> D\n',
  // Sketched by @mermaid-js/plugin-hand-drawn (its `extension` manifest): v12's look, aliased.
  handdrawn: '---\nconfig:\n  look: handDrawn\n---\nflowchart LR\n  A --> B\n',
};

const escape = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function section(name, text) {
  try {
    const { svg, warnings } = await mermaid.render(`ssr-${name}`, text);
    const codes = warnings.map((w) => w.code).join(' ');
    return `<section id="${name}" data-warnings="${escape(codes)}">${svg}</section>`;
  } catch (error) {
    const code = escape(String(error?.code ?? 'ERROR'));
    return `<section id="${name}"><pre class="error" data-code="${code}">${escape(String(error?.message))}</pre></section>`;
  }
}

const server = createServer(async (req, res) => {
  if (req.url !== '/') {
    res.writeHead(404).end();
    return;
  }
  const parts = [`<pre id="autoload" data-warnings="${escape(autoloaded.map((w) => w.code).join(' '))}"></pre>`];
  for (const [name, text] of Object.entries(DIAGRAMS)) parts.push(await section(name, text));
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><meta charset="utf-8"><title>SSR</title><body>${parts.join('')}</body>`);
});

server.listen(Number(process.env.PORT ?? 0), '127.0.0.1', () => {
  const { port } = server.address();
  console.log(`listening http://127.0.0.1:${port}`);
});
