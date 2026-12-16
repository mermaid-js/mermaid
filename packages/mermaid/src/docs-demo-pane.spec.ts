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

type Listener = (event: unknown) => void;

const fakeClassList = () => {
  const classes = new Set<string>();
  return {
    classes,
    add: (name: string) => void classes.add(name),
    contains: (name: string) => classes.has(name),
    toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)),
  };
};

const fakeElement = (children: unknown[] = []) => {
  const listeners = new Map<string, Listener[]>();
  return {
    textContent: '',
    className: '',
    innerHTML: '',
    style: { background: '', setProperty: () => undefined, removeProperty: () => undefined },
    classList: fakeClassList(),
    getBoundingClientRect: () => ({ height: 100 }),
    querySelectorAll: () => children,
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    dispatch: (type: string, target: unknown) => {
      for (const listener of listeners.get(type) ?? []) listener({ type, target });
    },
  };
};

/** A drawn SVG element with `data-ast="id"`. */
const drawnElement = (id: string) => {
  const el = {
    classList: fakeClassList(),
    getAttribute: (name: string) => (name === 'data-ast' ? id : null),
    closest: () => el,
  };
  return el;
};

const AST = {
  id: 'doc',
  type: 'Document',
  range: { start: 0, end: 20 },
  model: { secret: true },
  children: [{ id: 'n:A', type: 'Node', range: { start: 13, end: 14 }, label: { text: 'A' } }],
};

/** Runs a pane with the given origin. `framed: false` opens it as a top-level page. */
const startPane = (
  page: string,
  { origin, framed, drawn = [] }: { origin: string; framed: boolean; drawn?: unknown[] }
) => {
  const posted: Message[] = [];
  const initialized: unknown[] = [];
  const listeners: ((event: { source: unknown; data: unknown }) => void)[] = [];
  const mermaid = {
    initialize: (config: unknown) => {
      initialized.push(JSON.parse(JSON.stringify(config)));
    },
    render: () => Promise.resolve({ svg: '<svg></svg>' }),
    parse: () => Promise.resolve(true),
    prepare: () => Promise.resolve({ parse: { ast: AST } }),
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
  const out = fakeElement(drawn);
  runInNewContext(paneScript(page), {
    window,
    document: {
      body: fakeElement(),
      getElementById: (id: string) => (id === 'out' ? out : fakeElement()),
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
  const hover = (target: unknown) => out.dispatch('mousemove', target);
  const click = (target: unknown) => out.dispatch('click', target);
  const leave = () => out.dispatch('mouseleave', out);
  return { posted, initialized, send, sendFrom, hover, click, leave };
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

  it('sends the drawn ids alongside the plain AST without model or label data', async () => {
    const drawn = [drawnElement('n:A'), drawnElement('e:A>B')];
    const pane = startPane(page, { origin: 'null', framed: true, drawn });
    pane.send({ type: 'load', version });
    pane.send({ type: 'ast', requestId: 2, source: 'flowchart LR\n  A' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('ast');
    });
    expect(pane.posted.find((message) => message.type === 'ast')).toEqual({
      type: 'ast',
      requestId: 2,
      drawn: ['n:A', 'e:A>B'],
      ast: {
        id: 'doc',
        type: 'Document',
        range: { start: 0, end: 20 },
        children: [{ id: 'n:A', type: 'Node', range: { start: 13, end: 14 }, children: [] }],
      },
    });
  });

  it('marks the first drawn id it is given and says which one', async () => {
    const drawn = [drawnElement('n:A'), drawnElement('e:A>B')];
    const pane = startPane(page, { origin: 'null', framed: true, drawn });
    pane.send({ type: 'load', version });
    pane.send({ type: 'highlight', requestId: 3, ids: [42, 'n:X', 'e:A>B', 'n:A'] });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('highlighted');
    });
    expect(pane.posted.find((message) => message.type === 'highlighted')).toEqual({
      type: 'highlighted',
      requestId: 3,
      id: 'e:A>B',
    });
    expect(drawn.map((el) => el.classList.contains('ast-hl'))).toEqual([false, true]);
  });

  it('marks every drawn id it is given when asked for all of them', async () => {
    const drawn = [drawnElement('n:A'), drawnElement('e:A>B'), drawnElement('n:B')];
    const pane = startPane(page, { origin: 'null', framed: true, drawn });
    pane.send({ type: 'load', version });
    pane.send({ type: 'highlight', requestId: 5, ids: ['n:X', 'e:A>B', 'n:A'], all: true });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('highlighted');
    });
    expect(pane.posted.find((message) => message.type === 'highlighted')).toEqual({
      type: 'highlighted',
      requestId: 5,
      id: 'e:A>B',
    });
    expect(drawn.map((el) => el.classList.contains('ast-hl'))).toEqual([true, true, false]);
  });

  it('reports a hovered element once, and only after the framing page asked for the AST', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    const a = drawnElement('n:A');
    pane.hover(a);
    pane.click(a);
    expect(pane.posted.map((message) => message.type)).not.toContain('picked');
    pane.send({ type: 'ast', requestId: 4, source: 'flowchart LR\n  A' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('ast');
    });
    pane.hover(a);
    pane.hover(a);
    pane.hover(drawnElement('e:A>B'));
    expect(pane.posted.filter((message) => message.type === 'picked')).toEqual([
      { type: 'picked', id: 'n:A', clicked: false },
      { type: 'picked', id: 'e:A>B', clicked: false },
    ]);
  });

  it('reports each click on the hovered shape so it can be pinned and unpinned', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send({ type: 'ast', requestId: 4, source: 'flowchart LR\n  A' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('ast');
    });
    const a = drawnElement('n:A');
    pane.hover(a);
    pane.click(a);
    pane.click(a);
    expect(pane.posted.filter((message) => message.type === 'picked')).toEqual([
      { type: 'picked', id: 'n:A', clicked: false },
      { type: 'picked', id: 'n:A', clicked: true },
      { type: 'picked', id: 'n:A', clicked: true },
    ]);
  });

  it('reports a shape again after the framing page highlighted another one', async () => {
    const a = drawnElement('n:A');
    const pane = startPane(page, { origin: 'null', framed: true, drawn: [a, drawnElement('n:B')] });
    pane.send({ type: 'load', version });
    pane.send({ type: 'ast', requestId: 7, source: 'flowchart LR\n  A' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('ast');
    });
    pane.hover(a);
    pane.send({ type: 'highlight', requestId: 8, ids: ['n:B'] });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('highlighted');
    });
    pane.hover(a);
    expect(pane.posted.filter((message) => message.type === 'picked')).toEqual([
      { type: 'picked', id: 'n:A', clicked: false },
      { type: 'picked', id: 'n:A', clicked: false },
    ]);
  });

  it('reports a shape again when the pointer leaves it and comes back', async () => {
    const pane = startPane(page, { origin: 'null', framed: true });
    pane.send({ type: 'load', version });
    pane.send({ type: 'ast', requestId: 6, source: 'flowchart LR\n  A' });
    await vi.waitFor(() => {
      expect(pane.posted.map((message) => message.type)).toContain('ast');
    });
    const a = drawnElement('n:A');
    pane.hover(a);
    pane.hover({ closest: () => null });
    pane.hover(a);
    pane.leave();
    pane.hover(a);
    expect(pane.posted.filter((message) => message.type === 'picked')).toEqual([
      { type: 'picked', id: 'n:A', clicked: false },
      { type: 'picked', id: 'n:A', clicked: false },
      { type: 'picked', id: 'n:A', clicked: false },
    ]);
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
