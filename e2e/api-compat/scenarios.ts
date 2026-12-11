/**
 * Typical v12 uses of the public API (mermaid-js/mermaid-v13#1636, section 4: "`initialize`,
 * `run`, `render`, `parse`, `detectType` as used in v12"). Each scenario runs in a fresh page,
 * once with v12 and once with v13, and returns a plain description of what happened. The spec
 * compares the two descriptions.
 *
 * `run` is sent to the browser as source text (`page.evaluate`), so it may use only `window`
 * and `document`, nothing from this module. `usage` is the v12 code it stands for, shown in the
 * report. A scenario with `expected` describes a difference v13 makes on purpose: the report
 * shows the reason and does not count the difference as a failure.
 */

export interface Scenario {
  readonly id: string;
  /** The API function the scenario is about, for grouping in the report. */
  readonly api: 'initialize' | 'render' | 'parse' | 'detectType' | 'run' | 'API object';
  readonly title: string;
  /** The v12 code the scenario stands for. */
  readonly usage: string;
  readonly run: () => Promise<unknown>;
  /** A difference that is intended, with its reason and the decision or requirement behind it. */
  readonly expected?: { readonly reason: string; readonly ref: string };
  /** How the two results must relate; by default they must be equal. */
  readonly same?: (v12: unknown, v13: unknown) => boolean;
  /** What `same` checks, for the report, when it is not equality. */
  readonly sameMeans?: string;
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: 'api-object',
    api: 'API object',
    title: 'The functions on the `mermaid` object',
    usage: 'mermaid.initialize(…); mermaid.render(…); mermaid.run(…); …',
    run: async () => {
      const m = window.mermaid as Record<string, unknown>;
      return Object.keys(m)
        .filter((k) => typeof m[k] === 'function')
        .sort();
    },
    same: (v12, v13) => (v12 as string[]).every((f) => (v13 as string[]).includes(f)),
    sameMeans: 'v13 has every function v12 has (it may add more)',
  },
  {
    id: 'mermaid-api',
    api: 'API object',
    title: '`mermaid.mermaidAPI.render` (the old v9 entry point)',
    usage: "const { svg } = await mermaid.mermaidAPI.render('id', text);",
    run: async () => {
      const m = window.mermaid as { mermaidAPI?: { render?: unknown } };
      return { mermaidAPI: typeof m.mermaidAPI, render: typeof m.mermaidAPI?.render };
    },
    expected: {
      reason: 'v13 has no `mermaidAPI` object; its functions are on `mermaid` itself.',
      ref: 'R-API-5',
    },
  },
  {
    id: 'render-basic',
    api: 'render',
    title: '`render` resolves with the SVG, the diagram type and `bindFunctions`',
    usage: `mermaid.initialize({ startOnLoad: false });\nconst { svg, diagramType, bindFunctions } = await mermaid.render('graph1', text);`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const r = await m.render('graph1', 'flowchart LR\n  A[Start] --> B[End]');
      return {
        svg: typeof r.svg === 'string' && r.svg.trim().startsWith('<svg'),
        diagramType: r.diagramType,
      };
    },
  },
  {
    id: 'render-bind-functions',
    api: 'render',
    title: '`render` returns `bindFunctions` for a diagram without click callbacks',
    usage: `const { bindFunctions } = await mermaid.render('graph1', text);\nbindFunctions(el); // without ?.`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const r = await m.render('graph1', 'flowchart LR\n  A[Start] --> B[End]');
      return { bindFunctions: typeof r.bindFunctions };
    },
    expected: {
      reason:
        '`bindFunctions` is set only when `@mermaid-js/plugin-interactions` is registered. v12 typed it optional too, and its docs call it as `bindFunctions?.(el)`; code that calls it without `?.` throws.',
      ref: 'R-PLUG-9, MIGRATION.md',
    },
  },
  {
    id: 'render-insert',
    api: 'render',
    title: 'Insert the SVG into the page and call `bindFunctions`',
    usage: `const { svg, bindFunctions } = await mermaid.render('graph1', text);\nel.innerHTML = svg;\nbindFunctions?.(el);`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const el = document.getElementById('out')!;
      const r = await m.render('graph1', 'flowchart LR\n  A[Start] --> B[End]');
      el.innerHTML = r.svg;
      r.bindFunctions?.(el);
      const svg = el.querySelector('svg');
      return {
        inserted: svg !== null,
        labels: [...el.querySelectorAll('svg text, svg foreignObject')]
          .map((t) => t.textContent?.trim())
          .filter(Boolean)
          .sort(),
        hasSize: (svg?.getBoundingClientRect().width ?? 0) > 0,
      };
    },
  },
  {
    id: 'render-root-id',
    api: 'render',
    title: 'The `id` passed to `render` is the SVG element’s id',
    usage: `const { svg } = await mermaid.render('graph1', text);\ndocument.querySelector('#graph1')`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const el = document.getElementById('out')!;
      el.innerHTML = (await m.render('graph1', 'flowchart LR\n  A --> B')).svg;
      return { rootId: el.querySelector('svg')?.id ?? null };
    },
    expected: {
      reason:
        'The SVG has no root `id`, so two diagrams on one page never collide; the only ids are `<id>-title` and `<id>-desc`. Code that finds the diagram with `#<id>` must select it another way.',
      ref: 'R-A11Y-1, migration/010-flowchart-svg-structure.md',
    },
  },
  {
    id: 'render-types',
    api: 'render',
    title: '`render` of each common diagram type, and the `diagramType` it reports',
    usage: `const { diagramType } = await mermaid.render('d1', text);`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const texts: Record<string, string> = {
        flowchart: 'flowchart LR\n  A --> B',
        graph: 'graph TD\n  A --> B',
        sequence: 'sequenceDiagram\n  Alice->>Bob: Hi',
        class: 'classDiagram\n  Animal <|-- Duck',
        state: 'stateDiagram-v2\n  [*] --> Still',
        er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places',
        gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  section S\n  Task :a1, 2024-01-01, 3d',
        pie: 'pie\n  "Dogs" : 386\n  "Cats" : 85',
        journey: 'journey\n  title Day\n  section Go\n  Walk: 5: Me',
        gitGraph: 'gitGraph\n  commit\n  branch dev\n  commit',
        mindmap: 'mindmap\n  root\n    A\n    B',
        timeline: 'timeline\n  2021 : A\n  2022 : B',
        quadrant: 'quadrantChart\n  x-axis Low --> High\n  y-axis Low --> High\n  A: [0.3, 0.6]',
        xychart: 'xychart-beta\n  x-axis [a, b]\n  bar [1, 2]',
        sankey: 'sankey-beta\n  A,B,10',
        requirement: 'requirementDiagram\n  requirement r1 {\n  id: 1\n  text: t\n  }',
        c4: 'C4Context\n  Person(a, "A")',
      };
      const out: Record<string, string> = {};
      let n = 0;
      for (const [name, text] of Object.entries(texts)) {
        try {
          out[name] = (await m.render(`t${++n}`, text)).diagramType;
        } catch (e) {
          out[name] = `rejects: ${String((e as Error)?.message ?? e).split('\n')[0]}`;
        }
      }
      return out;
    },
  },
  {
    id: 'render-error',
    api: 'render',
    title: '`render` of a syntax error rejects and leaves nothing behind in the page',
    usage: `try { await mermaid.render('e1', brokenText); } catch (e) { show(e.message); }`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      try {
        await m.render('e1', 'flowchart LR\n  A[Start] -->');
        return { rejected: false };
      } catch (e) {
        return {
          rejected: true,
          hasMessage: typeof (e as Error)?.message === 'string' && (e as Error).message.length > 0,
        };
      }
    },
  },
  {
    id: 'render-error-cleanup',
    api: 'render',
    title: 'After a failed `render`, nothing is left in the page',
    usage: `await mermaid.render('e1', brokenText).catch(() => {});\ndocument.body.children.length // unchanged?`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const before = document.body.children.length;
      await m.render('e1', 'flowchart LR\n  A[Start] -->').catch(() => undefined);
      return { leftInPage: document.body.children.length - before };
    },
    expected: {
      reason:
        'v13 renders without the DOM, so a failed render leaves nothing behind. v12 left its temporary element in the page.',
      ref: 'R-API-1, MIGRATION.md',
    },
  },
  {
    id: 'render-concurrent',
    api: 'render',
    title: 'Several `render` calls at once all resolve',
    usage: `await Promise.all([mermaid.render('a', t1), mermaid.render('b', t2), mermaid.render('c', t3)]);`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const rs = await Promise.allSettled([
        m.render('c1', 'flowchart LR\n  A --> B'),
        m.render('c2', 'sequenceDiagram\n  A->>B: hi'),
        m.render('c3', 'pie\n  "a" : 1\n  "b" : 2'),
      ]);
      return rs.map((r) => (r.status === 'fulfilled' ? r.value.diagramType : 'rejected'));
    },
  },
  {
    id: 'render-same-id',
    api: 'render',
    title: '`render` twice with the same id',
    usage: `await mermaid.render('graph1', t1);\nawait mermaid.render('graph1', t2);`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const a = await m.render('same', 'flowchart LR\n  A --> B');
      const b = await m.render('same', 'flowchart LR\n  C --> D');
      return { both: Boolean(a.svg && b.svg), different: a.svg !== b.svg };
    },
  },
  {
    id: 'render-container',
    api: 'render',
    title: '`render` with a container element as third argument',
    usage: `await mermaid.render('graph1', text, document.getElementById('host'));`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const r = await m.render(
        'inside',
        'flowchart LR\n  A --> B',
        document.getElementById('host')
      );
      return { svg: typeof r.svg === 'string' && r.svg.includes('<svg') };
    },
  },
  {
    id: 'initialize-theme',
    api: 'initialize',
    title: '`initialize({ theme: "dark" })` changes the drawing',
    usage: `mermaid.initialize({ startOnLoad: false, theme: 'dark' });`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const plain = (await m.render('p1', 'flowchart LR\n  A --> B')).svg;
      m.initialize({ startOnLoad: false, theme: 'dark' });
      const dark = (await m.render('p1', 'flowchart LR\n  A --> B')).svg;
      return { changed: plain !== dark };
    },
  },
  {
    id: 'init-directive',
    api: 'initialize',
    title: 'An `%%{init: …}%%` directive in the text changes the drawing',
    usage: `%%{init: {"theme": "forest"}}%%\nflowchart LR\n  A --> B`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const plain = (await m.render('i1', 'flowchart LR\n  A --> B')).svg;
      const forest = (
        await m.render('i1', '%%{init: {"theme": "forest"}}%%\nflowchart LR\n  A --> B')
      ).svg;
      return { changed: plain !== forest };
    },
  },
  {
    id: 'front-matter-config',
    api: 'initialize',
    title: 'Front matter `config:` changes the drawing',
    usage: `---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const plain = (await m.render('f1', 'flowchart LR\n  A --> B')).svg;
      const forest = (
        await m.render('f1', '---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B')
      ).svg;
      return { changed: plain !== forest };
    },
  },
  {
    id: 'parse-valid',
    api: 'parse',
    title: '`parse` of valid text resolves with the diagram type',
    usage: `const result = await mermaid.parse(text); // { diagramType }`,
    run: async () => {
      const m = window.mermaid as any;
      const r = await m.parse('flowchart LR\n  A --> B');
      return { type: typeof r, diagramType: r?.diagramType };
    },
  },
  {
    id: 'parse-invalid',
    api: 'parse',
    title: '`parse` of a syntax error rejects',
    usage: `try { await mermaid.parse(brokenText); } catch (e) { … }`,
    run: async () => {
      const m = window.mermaid as any;
      try {
        await m.parse('flowchart LR\n  A[Start] -->');
        return { rejected: false };
      } catch (e) {
        return { rejected: true, hasMessage: typeof (e as Error)?.message === 'string' };
      }
    },
  },
  {
    id: 'parse-suppress',
    api: 'parse',
    title: '`parse(text, { suppressErrors: true })` resolves `false` for a syntax error',
    usage: `const ok = await mermaid.parse(brokenText, { suppressErrors: true });`,
    run: async () => {
      const m = window.mermaid as any;
      return { value: await m.parse('flowchart LR\n  A[Start] -->', { suppressErrors: true }) };
    },
  },
  {
    id: 'parse-error-handler',
    api: 'parse',
    title: '`setParseErrorHandler` is called for a syntax error',
    usage: `mermaid.setParseErrorHandler((err, hash) => show(err));\nawait mermaid.parse(brokenText).catch(() => {});`,
    run: async () => {
      const m = window.mermaid as any;
      let called = 0;
      m.setParseErrorHandler(() => {
        called++;
      });
      let rejected = false;
      try {
        await m.parse('flowchart LR\n  A[Start] -->');
      } catch {
        rejected = true;
      }
      return { called: called > 0, rejected };
    },
  },
  {
    id: 'detect-type',
    api: 'detectType',
    title: '`detectType` names the diagram type',
    usage: `const type = mermaid.detectType(text);`,
    run: async () => {
      const m = window.mermaid as any;
      // v12 registers its detectors on the first initialize, render or parse.
      m.initialize({ startOnLoad: false });
      const texts: Record<string, string> = {
        flowchart: 'flowchart LR\n  A --> B',
        graph: 'graph TD\n  A --> B',
        sequence: 'sequenceDiagram\n  A->>B: hi',
        'state-v2': 'stateDiagram-v2\n  [*] --> A',
        state: 'stateDiagram\n  [*] --> A',
        class: 'classDiagram\n  A <|-- B',
        er: 'erDiagram\n  A ||--o{ B : has',
        gantt: 'gantt\n  title T',
        pie: 'pie\n  "a" : 1',
        gitGraph: 'gitGraph\n  commit',
        'front matter': '---\ntitle: T\n---\nflowchart LR\n  A --> B',
        directive: '%%{init: {"theme": "dark"}}%%\nsequenceDiagram\n  A->>B: hi',
        comment: '%% a comment\nflowchart LR\n  A --> B',
      };
      const out: Record<string, string> = {};
      for (const [name, text] of Object.entries(texts)) {
        try {
          out[name] = m.detectType(text);
        } catch (e) {
          out[name] = `throws ${(e as Error)?.name ?? 'error'}`;
        }
      }
      return out;
    },
  },
  {
    id: 'detect-type-unknown',
    api: 'detectType',
    title: '`detectType` of unknown text throws, and the error it throws',
    usage: `try { mermaid.detectType('not a diagram'); } catch (e) { e.name }`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      try {
        return { threw: false, type: m.detectType('not a diagram') };
      } catch (e) {
        return { threw: true, name: (e as Error)?.name };
      }
    },
    expected: {
      reason:
        'v13 throws a `MermaidError` with `code: "UNSUPPORTED_DIAGRAM"` where v12 threw `UnknownDiagramError`. Code that checks `e.name` must check `e.code`.',
      ref: 'R-ERR-1, MIGRATION.md',
    },
  },
  {
    id: 'run-default',
    api: 'run',
    title: '`run()` renders every `.mermaid` element and marks it processed',
    usage: `<pre class="mermaid">…</pre>\nmermaid.initialize({ startOnLoad: false });\nawait mermaid.run();`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="mermaid">flowchart LR\n  A --> B</pre><pre class="mermaid">sequenceDiagram\n  A->>B: hi</pre>';
      m.initialize({ startOnLoad: false });
      await m.run();
      // `pre`, not `.mermaid`: v13's svg has the class `mermaid` too.
      const els = [...host.querySelectorAll('pre')];
      return {
        rendered: els.map((e) => e.querySelector('svg') !== null),
        processed: els.map((e) => e.getAttribute('data-processed')),
      };
    },
  },
  {
    id: 'run-twice',
    api: 'run',
    title: '`run()` a second time leaves processed elements alone',
    usage: `await mermaid.run();\nawait mermaid.run();`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML = '<pre class="mermaid">flowchart LR\n  A --> B</pre>';
      m.initialize({ startOnLoad: false });
      await m.run();
      const first = host.innerHTML;
      await m.run();
      return { svgs: host.querySelectorAll('svg').length, unchanged: host.innerHTML === first };
    },
  },
  {
    id: 'run-query-selector',
    api: 'run',
    title: '`run({ querySelector })` renders only the matching elements',
    usage: `await mermaid.run({ querySelector: '.diagram' });`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="diagram">flowchart LR\n  A --> B</pre><pre class="mermaid">flowchart LR\n  C --> D</pre>';
      m.initialize({ startOnLoad: false });
      await m.run({ querySelector: '.diagram' });
      return {
        diagram: host.querySelector('.diagram svg') !== null,
        mermaid: host.querySelector('.mermaid svg') !== null,
      };
    },
  },
  {
    id: 'run-nodes',
    api: 'run',
    title: '`run({ nodes })` renders only the given elements',
    usage: `await mermaid.run({ nodes: [element] });`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="mermaid" id="one">flowchart LR\n  A --> B</pre><pre class="mermaid" id="two">flowchart LR\n  C --> D</pre>';
      m.initialize({ startOnLoad: false });
      await m.run({ nodes: [document.getElementById('one')] });
      return {
        one: host.querySelector('#one svg') !== null,
        two: host.querySelector('#two svg') !== null,
      };
    },
  },
  {
    id: 'run-error',
    api: 'run',
    title: '`run()` with a broken diagram between two valid ones',
    usage: `try { await mermaid.run(); } catch (e) { … }`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="mermaid">flowchart LR\n  A --> B</pre><pre class="mermaid">flowchart LR\n  A[Start] --></pre><pre class="mermaid">flowchart LR\n  C --> D</pre>';
      m.initialize({ startOnLoad: false });
      let rejected = false;
      try {
        await m.run();
      } catch {
        rejected = true;
      }
      // `pre`, not `.mermaid`: v13's svg has the class `mermaid` too.
      const els = [...host.querySelectorAll('pre')];
      return {
        rejected,
        validRendered: [els[0], els[2]].map((e) => e.querySelector('svg') !== null),
        brokenShowsSomething: els[1].querySelector('svg') !== null,
      };
    },
  },
  {
    id: 'run-suppress-errors',
    api: 'run',
    title: '`run({ suppressErrors: true })` resolves despite a broken diagram',
    usage: `await mermaid.run({ querySelector: '.mermaid', suppressErrors: true });`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="mermaid">flowchart LR\n  A[Start] --></pre><pre class="mermaid">flowchart LR\n  C --> D</pre>';
      m.initialize({ startOnLoad: false });
      let rejected = false;
      try {
        // v12 needs querySelector next to the option: without it, run() throws before it
        // renders anything, and suppressErrors hides that.
        await m.run({ querySelector: '.mermaid', suppressErrors: true });
      } catch {
        rejected = true;
      }
      return {
        rejected,
        validRendered: host.querySelectorAll('pre')[1].querySelector('svg') !== null,
      };
    },
  },
  {
    id: 'run-post-render-callback',
    api: 'run',
    title: '`run({ postRenderCallback })` is called once per diagram with its id',
    usage: `await mermaid.run({ querySelector: '.mermaid', postRenderCallback: (id) => console.log(id) });`,
    run: async () => {
      const m = window.mermaid as any;
      const host = document.getElementById('host')!;
      host.innerHTML =
        '<pre class="mermaid">flowchart LR\n  A --> B</pre><pre class="mermaid">flowchart LR\n  C --> D</pre>';
      m.initialize({ startOnLoad: false });
      const ids: unknown[] = [];
      // v12 needs querySelector next to postRenderCallback: without it, run() throws.
      await m.run({ querySelector: '.mermaid', postRenderCallback: (id: unknown) => ids.push(id) });
      return {
        calls: ids.length,
        strings: ids.every((i) => typeof i === 'string' && i.length > 0),
      };
    },
  },
  {
    id: 'click-link',
    api: 'render',
    title: '`click A "https://…"` makes the node a link',
    usage: `flowchart LR\n  A --> B\n  click A "https://example.com" "Tooltip"`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false });
      const el = document.getElementById('out')!;
      const r = await m.render(
        'l1',
        'flowchart LR\n  A --> B\n  click A "https://example.com" "Tooltip"'
      );
      el.innerHTML = r.svg;
      r.bindFunctions?.(el);
      const a = el.querySelector('a');
      const href = a?.getAttribute('href') ?? a?.getAttribute('xlink:href') ?? null;
      // v12 normalises the URL (adds the trailing slash); compare the URLs, not the strings.
      return { link: href === null ? null : new URL(href).href };
    },
  },
  {
    id: 'click-callback',
    api: 'render',
    title: '`click A callback` with `securityLevel: "loose"` calls a page function',
    usage: `mermaid.initialize({ startOnLoad: false, securityLevel: 'loose' });\nwindow.callback = (id) => …;\n// flowchart LR\n//   A --> B\n//   click A callback`,
    run: async () => {
      const m = window.mermaid as any;
      m.initialize({ startOnLoad: false, securityLevel: 'loose' });
      const seen: unknown[] = [];
      (window as any).callback = (id: unknown) => seen.push(id);
      const el = document.getElementById('out')!;
      const r = await m.render('k1', 'flowchart LR\n  A --> B\n  click A callback');
      el.innerHTML = r.svg;
      r.bindFunctions?.(el);
      const node = el.querySelector('[data-id="A"]') ?? el.querySelector('[id*="flowchart-A-"]');
      node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((done) => setTimeout(done, 50));
      return { nodeFound: node !== null, called: seen.length > 0 };
    },
    expected: {
      reason:
        'v13 binds click callbacks only with `@mermaid-js/plugin-interactions` registered; without it the render warns.',
      ref: 'D585, MIGRATION.md',
    },
  },
];
