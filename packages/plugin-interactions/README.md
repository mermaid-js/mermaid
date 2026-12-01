# @mermaid-js/plugin-interactions (v13 alpha)

Brings back the v12 click callbacks (flowchart `click A callback`, `call fn()`; class `callback A "fn"`, `click A call fn()`; gantt `click a call fn()`, on the task's bar and label) and the sequence actor menus (`link`, `links`, `properties`, `details`) as a Mermaid v13 extension plugin. Links (`click A "url"`, class `link A "url"`, gantt `click a href "url"`) and tooltips work without it. Without it, actor menus are ignored and the svg is the same either way.

```js
import mermaid from 'mermaid';
import { interactions } from '@mermaid-js/plugin-interactions';

mermaid.initialize({ securityLevel: 'loose' }); // callbacks only; see the warning below
await mermaid.registerExternalDiagrams([interactions]);
```

> [!WARNING]
> A callback is a function on `window` that the diagram text names and passes arguments to
> (`click A call app.handlers.go("x")` calls `window.app.handlers.go("x")`). Whoever writes the
> diagram chooses which function runs and with what. Turn callbacks on only for diagram text you
> trust.

Callbacks run only when the plugin is registered **and** `initialize({ securityLevel: 'loose' })`
is set, as in Mermaid v12. Under any other level (`default`, `strict`, `antiscript`, `sandbox`, or
unset) no callback is bound, and the render adds one `CALLBACK_IGNORED` warning. Diagram text
cannot set `securityLevel` (front matter and directives are refused), so only the page can turn
callbacks on. Links, tooltips and actor menus do not need `loose`. For link URLs `loose` acts as
`default`, with no warning (D634).

An actor menu is an HTML `div.actorPopupMenu` (with `data-menu-for="<id>"`) that the plugin puts right after the diagram's `<svg>`, never inside it. It holds a `div.actorPopupMenuPanel` (plus the actor's `properties.class`) with one `a` per link, which opens in a new tab. A click on the actor's top or bottom symbol toggles it, and it opens below the top symbol. With `sequence.forceMenus: true`, every menu is shown all the time. Menu links get the same URL checks as flowchart links (`securityLevel`, `linkSchemes`). A refused link becomes `about:blank`, as in v12.

JSON diagrams get a fold toggle: a click on a summary row (`{3 keys}`, `[2 items]`), or on the stub of a folded fan-out item, folds or unfolds it. The plugin adds or removes a `path@{ view: collapsed }` or `path@{ view: expanded }` line in the diagram text and draws the diagram again, through the mount context that `mount()` and `run()` give `afterMount` (`{ source, rerender(text) }`, D833). A diagram rendered with `render()` and bound by hand with `bindFunctions(el)` gets no toggle. `initialize({ interactions: { foldToggle: false } })` turns it off.

Binding is keyed on content: calling `bindFunctions` again with the same interactions adds nothing, and calling it with different ones replaces what was bound for that svg. `mount()` rebinds on every render. When one element holds several diagrams, each render binds only its own svg.

Install `@mermaid-js/plugin-interactions@v13-alpha` together with the newest `mermaid@v13-alpha`.

> [!WARNING]
> Alpha: APIs can change between builds. Pin an exact version.
