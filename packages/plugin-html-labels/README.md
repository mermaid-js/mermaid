# @mermaid-js/plugin-html-labels

HTML labels for Mermaid v13, as v12 drew them with `htmlLabels: true`: raw HTML in a label is rendered, and a markdown string becomes HTML. Without the plugin, v13 draws every label as SVG text and drops HTML tags other than bold, italic and `<br>`.

```js
import mermaid from 'mermaid';
import { htmlLabels } from '@mermaid-js/plugin-html-labels';

await mermaid.registerPlugins([htmlLabels]);
await mermaid.run(); // labels are HTML from here on
```

Registering the plugin turns HTML labels on. `htmlLabels: false` turns them off, as in v12; the plugin's own config key is `html.labels`. Diagram text can set it too, as in v12. To keep that to your page, list the key in `secure`: `mermaid.initialize({ secure: ['html'] })`.

Coming from v12: [the migration guide](https://github.com/mermaid-js/mermaid-v13/blob/mermaid-v13/v13/docs/MIGRATION.md#html-labels).

Install `@mermaid-js/plugin-html-labels@v13-beta` together with the newest `mermaid@v13-beta`.

## The svg string holds no HTML

`mermaid.render()` still returns a string that is safe to insert with no sanitizer. Each HTML label is a sized placeholder in it. The HTML enters the page when the diagram is mounted:

- `mermaid.run()` and `mermaid.mount()` do it for you.
- If you insert the string yourself, call `bindFunctions` on the result, as v12 pages did for click callbacks:

  ```js
  const result = await mermaid.render('id', text);
  element.innerHTML = result.svg;
  result.bindFunctions?.(element);
  ```

- For a string you stored and insert later, call `mountHtmlLabels`:

  ```js
  import { mountHtmlLabels } from '@mermaid-js/plugin-html-labels';

  element.innerHTML = storedSvg;
  mountHtmlLabels(element); // pass { linkSchemes } if you set them for the render
  ```

Until it is mounted, the diagram shows no label text. If you export the string, or show it through `<img>`, set `htmlLabels: false`.

## What a label may hold

Every label goes through [DOMPurify](https://github.com/cure53/DOMPurify) before it enters the page, when it is measured and again when it is mounted. The sanitizer cannot be turned off or configured.

- **Elements:** text formatting (`b`, `i`, `u`, `s`, `em`, `strong`, `code`, `sub`, `sup`, `small`, `mark`, `span`, `font` and the like), blocks (`div`, `p`, `h1` to `h6`, `blockquote`, `pre`, `hr`, `br`), lists, tables, `a` and `img`. The full list is the exported `ALLOWED_TAGS`.
- **Links and images:** `href` passes core's link check (`checkUrl`: relative URLs and `linkSchemes`, http/https/mailto by default). `src` passes core's image check (`checkImageUrl`: relative URLs, `http`/`https`, and inline raster `data:image/*` for `png`, `jpeg`, `gif`, `webp`; `data:image/svg+xml` is always refused). Refused attributes are stripped with `URL_REFUSED`. Allowed `<img>` sources are preloaded during `prepare()` / `render()` before labels are measured, and images without an explicit `width` attribute or style default to `5 × fontSize` when alone in a label or `width: 100%` beside text (D858). Where v12 widened the label, in a flowchart node (not a circle, double circle, collapsed group, block, or node drawn with `img` or `icon`), a plain state (not a composite state's title), an agentflow vertex (not a collapsed card), a use case or a use case note, it is at least `minNodeWidth` wide (up to `wrappingWidth`), as in v12, so an image beside text fills it. An image narrower than its label is centred, unless it has its own horizontal margin. A link that opens a new window gets `rel="noopener noreferrer"`.
- **Styles:** a `style` attribute is kept, without declarations that position the element or name something to load (`url(…)`). This does not catch everything CSS can load, a `url(…)` reached through `var()` for example, so a label's style may still make a request. That is why the plugin is off under `stricter`.
- **Anything else** shaped like a tag, such as `List<T>` or `<iframe>`, is shown as written. `<script>` and `<style>` are dropped with what they hold.
- **Text shaped like an allowed tag** is read as that tag. `<table data>` becomes an empty `<table>`, and the words are lost. A label whose text becomes an element that draws nothing (no text, no image) warns `HTML_LABEL_EMPTIED`. To show such text as written, escape the brackets: `#lt;table data#gt;`.

Mermaid draws no style sheet. A label takes the font and text colour of the diagram. Its wrapper has the class `html-label` if your page wants to style it, and in node/edge/group diagrams (flowchart, class, state, ER, requirement, architecture, agentflow, block, C4, usecase, mindmap, kanban, ishikawa and eventmodeling) also v12's class: `nodeLabel` for a node's label or a group's, `edgeLabel` for an edge's. Non-graph diagrams and diagram titles have only `html-label`.

## Where labels stay SVG

- Outside a browser (Node, a worker), in a deterministic render (`deterministic: true`) and in text output. The output is then the same as without the plugin.
- Under `securityLevel: 'stricter'`, which this plugin does not support. The render warns `HTML_LABELS_STRICTER`.
- A label with math (`$$…$$`) or an icon (`fa:…`), so `@mermaid-js/plugin-math` and `@mermaid-js/plugin-icons` still draw it.
- Text a diagram draws without Mermaid's label layout: all of it in gitgraph, info, railroad, sankey, treeView and wardley diagrams, and part of it in cynefin, gantt, packet, treemap (section and leaf values stay SVG while titles, section names and leaf names become HTML) and xychart.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
