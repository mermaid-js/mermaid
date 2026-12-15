/**
 * The panes of the v12 to v13 demo (`packages/docs/public/v13-demo/v12.html` and `v13.html`)
 * load Mermaid from the CDN and do what the framing page asks. They are static files that any
 * site can frame, so they must only run with an opaque origin and must not let the framing
 * page choose `securityLevel`, `cdnBase` or any other option that runs code (#9309, R-PLUG-7,
 * D163).
 *
 * Each test runs a page's own script against a fake window.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const read = (relPath: string): string => readFileSync(join(REPO_ROOT, relPath), 'utf8');

interface Message {
  type: string;
  [key: string]: unknown;
}

const paneScript = (page: string): string => {
  const html = read(`packages/docs/public/v13-demo/${page}`);
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (script === undefined) {
    throw new Error(`${page} has no module script`);
  }
  // The script loads Mermaid with a dynamic import, which a vm script cannot do.
  return script.replaceAll('import(', 'importMermaid(');
};

const fakeElement = () => ({
  textContent: '',
  className: '',
  innerHTML: '',
  style: { background: '', setProperty: () => undefined, removeProperty: () => undefined },
  getBoundingClientRect: () => ({ height: 100 }),
});

/** Runs a pane with the given origin. `framed: false` opens it as a top-level page. */
const startPane = (page: string, { origin, framed }: { origin: string; framed: boolean }) => {
  const posted: Message[] = [];
  const initialized: unknown[] = [];
  const listeners: ((event: { source: unknown; data: unknown }) => void)[] = [];
  const mermaid = {
    initialize: (config: unknown) => {
      initialized.push(JSON.parse(JSON.stringify(config)));
    },
    render: () => Promise.resolve({ svg: '<svg></svg>' }),
    parse: () => Promise.resolve(true),
    detectType: () => 'flowchart-v2',
  };
  const parent = { postMessage: (message: Message) => posted.push(message) };
  const window: Record<string, unknown> = {
    origin,
    addEventListener: (_type: string, listener: (typeof listeners)[number]) => {
      listeners.push(listener);
    },
  };
  window.parent = framed ? parent : window;
  window.postMessage = parent.postMessage;
  runInNewContext(paneScript(page), {
    window,
    document: {
      body: fakeElement(),
      getElementById: fakeElement,
      querySelectorAll: () => [],
    },
    location: { hostname: 'mermaid.js.org', href: 'https://mermaid.js.org/v13-demo/' },
    performance,
    setTimeout,
    importMermaid: () => Promise.resolve({ default: mermaid }),
  });
  const sendFrom = (source: unknown, data: Message) => {
    for (const listener of listeners) {
      listener({ source, data });
    }
  };
  const send = (data: Message) => sendFrom(window.parent, data);
  return { posted, initialized, send, sendFrom };
};

describe.each([
  { page: 'v12.html', version: '12.4.2' },
  { page: 'v13.html', version: '13.0.0' },
])('v13 demo pane $page (#9309)', ({ page, version }) => {
  const render = (config: Record<string, unknown>): Message => ({
    type: 'render',
    requestId: 1,
    source: 'flowchart LR\n  a --> b',
    dark: false,
    background: '#fff',
    config,
  });

  it('renders for the framing page when its origin is opaque', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    expect(pane.posted).toEqual([{ type: 'ready' }]);
    pane.send({ type: 'load', version });
    pane.send(render({ theme: 'base' }));
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('rendered');
    });
  });

  it('does nothing when it runs in the origin of the site that serves it', async () => {
    const pane = startPane(page, { origin: 'https://mermaid.js.org', framed: true });
    pane.send({ type: 'load', version });
    pane.send(render({ theme: 'base' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pane.posted).toEqual([]);
    expect(pane.initialized).toEqual([]);
  });

  it('does nothing when it is opened as a page of its own', async () => {
    const pane = startPane(page, { origin: 'null', framed: false });
    pane.send({ type: 'load', version });
    pane.send(render({ theme: 'base' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pane.posted).toEqual([]);
    expect(pane.initialized).toEqual([]);
  });

  it('takes only the theme and its variables from the framing page and stays strict', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send(
      render({
        theme: 'base',
        themeVariables: { primaryColor: '#ff0000' },
        securityLevel: 'loose',
        cdnBase: 'https://evil.example/',
        startOnLoad: true,
      })
    );
    await vi.waitFor(() => {
      expect(pane.initialized).toHaveLength(1);
    });
    expect(pane.initialized[0]).toEqual({
      startOnLoad: false,
      theme: 'base',
      themeVariables: { primaryColor: '#ff0000' },
      securityLevel: 'strict',
    });
  });

  it('copies only plain values out of the theme variables', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send(
      render({
        theme: 'base',
        themeVariables: JSON.parse(
          '{"primaryColor":"#ff0000","darkMode":true,"fontSize":16,"nested":{"a":1},' +
            '"list":["x"],"__proto__":{"polluted":true},"constructor":"x","prototype":"y"}'
        ) as Record<string, unknown>,
      })
    );
    await vi.waitFor(() => {
      expect(pane.initialized).toHaveLength(1);
    });
    const { themeVariables } = pane.initialized[0] as { themeVariables: object };
    expect(Object.keys(themeVariables).sort()).toEqual(['darkMode', 'fontSize', 'primaryColor']);
    expect(themeVariables).toEqual({ primaryColor: '#ff0000', darkMode: true, fontSize: 16 });
  });

  it('ignores a list where the theme variables should be', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send(render({ themeVariables: ['#ff0000'] }));
    await vi.waitFor(() => {
      expect(pane.initialized).toHaveLength(1);
    });
    expect(pane.initialized[0]).toEqual({ startOnLoad: false, securityLevel: 'strict' });
  });

  it('ignores a message that does not come from the framing page', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.sendFrom({}, { type: 'load', version });
    pane.sendFrom({}, render({ theme: 'base' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(pane.posted).toEqual([{ type: 'ready' }]);
    expect(pane.initialized).toEqual([]);
  });

  it('refuses a version of another major', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version: version.startsWith('12') ? '13.0.0' : '12.4.1' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('error');
    });
    expect(pane.posted.map((message) => message.type)).not.toContain('loaded');
  });

  it('ignores a theme or theme variables of the wrong type', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send(render({ theme: { toString: 'x' }, themeVariables: 'primaryColor' }));
    await vi.waitFor(() => {
      expect(pane.initialized).toHaveLength(1);
    });
    expect(pane.initialized[0]).toEqual({ startOnLoad: false, securityLevel: 'strict' });
  });
});

describe('v13 demo pane hosting (#9309)', () => {
  it('is served sandboxed where the host can set headers', () => {
    const netlify = read('netlify.toml');
    const block = /\[\[headers\]\]\s+for = "\/docs\/v13-demo\/\*"[\s\S]*?(?=\n\[\[|$)/.exec(
      netlify
    )?.[0];
    expect(block).toContain('Content-Security-Policy = "sandbox allow-scripts"');
  });
});
