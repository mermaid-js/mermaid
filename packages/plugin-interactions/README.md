# @mermaid-js/plugin-interactions

Brings back the v12 click callbacks (flowchart `click A callback`, `call fn()`; class `callback A "fn"`, `click A call fn()`; gantt `click a call fn()`, on the task's bar and label) and the sequence actor menus (`link`, `links`, `properties`, `details`) as a Mermaid v13 extension plugin. Links (`click A "url"`, class `link A "url"`, gantt `click a href "url"`) and tooltips work without it. Without it, actor menus are ignored and the svg is the same either way.

```js
import mermaid from 'mermaid';
import { interactions } from '@mermaid-js/plugin-interactions';

mermaid.initialize({ securityLevel: 'loose' }); // required for callbacks and actor menus; see below
await mermaid.registerPlugins([interactions]);
```

> [!WARNING]
> A callback is a function on `window` that the diagram text names and passes arguments to
> (`click A call app.handlers.go("x")` calls `window.app.handlers.go("x")`). Whoever writes the
> diagram chooses which function runs and with what. Turn callbacks on only for diagram text you
> trust.

Callbacks and sequence actor menus run only when the plugin is registered **and**
`initialize({ securityLevel: 'loose' })` is set (D554, amended by D854). Under any other level
(`strict`, `stricter`, `antiscript`, `sandbox`, retired `default`, or unset) no callback or actor
menu is bound, and the render adds one `CALLBACK_IGNORED` or `MENU_IGNORED` warning. Diagram text
cannot set `securityLevel` (front matter and directives are refused), so only the page can turn
them on. Static `<a href>` links and tooltips keep working under `strict`. For link URLs `loose`
follows `strict`, with no `SECURITY_LEVEL` warning (D854).

An actor menu is an HTML `div.actorPopupMenu` (with `data-menu-for="<id>"`) that the plugin puts right after the diagram's `<svg>`, never inside it. It holds a `div.actorPopupMenuPanel` (plus the actor's `properties.class`) with one `a` per link, which opens in a new tab. A click on the actor's top or bottom symbol toggles it, and it opens below the top symbol. With `sequence.forceMenus: true`, every menu is shown all the time. Menu links get the same URL checks as flowchart links (`securityLevel`, `linkSchemes`). A refused link becomes `about:blank`, as in v12.

JSON diagrams get a fold toggle: a click on a summary row (`{3 keys}`, `[2 items]`), or on the stub of a folded fan-out item, folds or unfolds it. The plugin adds or removes a `path@{ view: collapsed }` or `path@{ view: expanded }` line in the diagram text and draws the diagram again, through the mount context that `mount()` and `run()` give `afterMount` (`{ source, rerender(text) }`, D833). A diagram rendered with `render()` and bound by hand with `bindFunctions(el)` gets no toggle. `initialize({ interactions: { foldToggle: false } })` turns it off.

Flowcharts have the same toggle, with the same switch. A badge marks what folds: `−` on an open subgraph or `mermaid` block, and `+n` on a folded one that hides `n` nodes. A click on a folded one opens it, and a click on the badge or title of an open one (or on a block's frame) folds it, through its `id@{ view: collapsed }` statement. Those statements also set what is folded when the page loads. The badges are added to the mounted svg only: the svg that `render()` returns has none. An id with a `click` statement keeps that click. A subgraph whose id is its title cannot be folded by a click when the title holds characters that an id cannot.

Binding is keyed on content: calling `bindFunctions` again with the same interactions adds nothing, and calling it with different ones replaces what was bound for that svg. `mount()` rebinds on every render. When one element holds several diagrams, each render binds only its own svg.

Install with `npm install @mermaid-js/plugin-interactions`.
