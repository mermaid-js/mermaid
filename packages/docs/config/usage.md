---
description: 'How to use Mermaid in a web page or app: install from npm or a CDN, initialize, render with the API, bind events, and choose a security level.'
---

# Usage

Mermaid is a JavaScript tool that makes use of a Markdown based syntax to render customizable diagrams, charts and visualizations.

Diagrams can be re-rendered/modified by modifying their descriptions.

### CDN

[https://www.jsdelivr.com/package/npm/mermaid](https://www.jsdelivr.com/package/npm/mermaid)

Please note that you can switch versions through the dropdown box at the top right.

## Using mermaid

For the majority of users, Using the [Live Editor](https://mermaid.live/) would be sufficient, however you may also opt to deploy mermaid as a dependency or using the [Mermaid API](./setup/README.md).

We have compiled some Video [Tutorials](../ecosystem/tutorials.md) on how to use the Mermaid Live Editor.

### Installing and Hosting Mermaid on a Webpage

**Using the npm package:**

Requirements:

- Node.js >= 20

```bash
# NPM
npm install mermaid
# Yarn
yarn add mermaid
# PNPM
pnpm add mermaid
```

```note
While Mermaid v13 is in beta (`mermaid@latest` still points to v12), install with `@v13-beta` (`npm install mermaid@v13-beta`, `@mermaid-js/mermaid-base@v13-beta`, or `@mermaid-js/mermaid-max@v13-beta`).
```

#### Which package?

Mermaid v13 ships three installable distribution tiers. See [Installation & Packages](../intro/installation.md) for full recipes and defaults.

| Package | What it includes | When to use it |
| --- | --- | --- |
| `@mermaid-js/mermaid-base` | Public API (`mermaid`, `createMermaid`, `render`, `prepare`, `renderSync`, `preload`, `run`, `mount`, `registerPlugins`), registry, first-party detectors, and DOM adapter — no diagram packages bundled | Smallest install and bundle; register only the `@mermaid-js/diagram-*` packages you need |
| `mermaid` *(recommended)* | `@mermaid-js/mermaid-base` plus all 34 first-party diagram types and built-in layouts (`layered`, `tree`, `compass`, `swimlane`), with zero third-party runtime dependencies | Default choice for most websites, apps, and servers |
| `@mermaid-js/mermaid-max` | Everything in `mermaid` plus all 8 first-party browser plugins and optional layouts (`hand-drawn`, `html-labels`, `icons`, `interactions`, `math`, `elk`, `tidy-tree`, `grid`), loaded lazily on first use | Full v12 feature parity in one import |

```note
From npm, `startOnLoad` defaults to **`false`** across `@mermaid-js/mermaid-base`, `mermaid`, and `@mermaid-js/mermaid-max`: importing the package registers no `load` listener and renders nothing until you call `render()`, `run()`, or `initialize({ startOnLoad: true })`. In the CDN builds, `startOnLoad` stays **`true`** by default.
```

### Supported browsers and runtimes

Mermaid v13's published bundles target ES2022 and run without a browser DOM in Node.js 20+, Deno, web workers, and modern browsers.

**Hosting mermaid on a web page (CDN):**

> Note: This topic is explored in greater depth in the [User Guide for Beginners](../intro/getting-started.md) and [Installation & Packages](../intro/installation.md).

The easiest way to integrate mermaid on a web page requires two elements:

- A graph definition, inside `<pre>` tags labeled `class=mermaid`.

Example:

```html
<pre class="mermaid">
    flowchart LR
    A --- B
    B --> C[Approved]
    B --> D(Pending)
</pre>
```

- The recommended lazy ES module CDN script (`mermaid.esm.min.mjs`):

```html
<script type="module">
  import mermaid from '<CDN_URL>/mermaid@<MERMAID_VERSION>/dist/mermaid.esm.min.mjs';
</script>
```

Need math, icons, hand-drawn look, HTML labels, click callbacks, or `elk` / `tidy-tree` / `grid` layouts on a CDN page? Load `@mermaid-js/mermaid-max`'s self-contained lazy ES module build instead:

```html
<script type="module">
  import mermaid from '<CDN_URL>/@mermaid-js/mermaid-max@<MERMAID_VERSION>/dist/mermaid-max.esm.min.mjs';
</script>
```

```note
For backwards compatibility with existing classic `<script>` tags, `file://` pages, and hosts that cannot load ES modules, `mermaid` also ships self-contained single-file classic bundles (`dist/mermaid.min.js` and `dist/mermaid.js`) with every first-party diagram type and no extension plugins. New pages should use `mermaid.esm.min.mjs` above.
```

**In the CDN builds, `startOnLoad` defaults to `true`, so when the page finishes loading Mermaid locates `<pre class="mermaid">` elements and replaces them with rendered SVGs.**

### Fonts

Every built-in theme uses the same default `fontFamily` stack:

```css
Arimo, Arial, "Liberation Sans", Helvetica, sans-serif
```

Because these four fonts share the same advance widths, diagrams fit their boxes on macOS, Windows, and Linux without loading any web font. Mermaid ships no font files and never emits `@font-face` or `@import`.

If you want identical glyphs on every platform, load Arimo (weights 400 and 700, normal and italic) on your page, for example:

```html
<link rel="stylesheet" href="<CDN_URL>/@fontsource/arimo@5/400.css" />
<link rel="stylesheet" href="<CDN_URL>/@fontsource/arimo@5/400-italic.css" />
<link rel="stylesheet" href="<CDN_URL>/@fontsource/arimo@5/700.css" />
<link rel="stylesheet" href="<CDN_URL>/@fontsource/arimo@5/700-italic.css" />
```

See [Fonts](./fonts.md) for self-hosting Arimo, Linux server rasterization packages, emoji and CJK rules, ready-made v12 tables, and generating custom tables with `mermaid font-table`.

## Simple full example:

```html
<!doctype html>
<html lang="en">
  <body>
    <pre class="mermaid">
  graph LR
      A --- B
      B-->C[fa:fa-ban forbidden]
      B-->D(fa:fa-spinner);
    </pre>
    <script type="module">
      import mermaid from '<CDN_URL>/mermaid@<MERMAID_VERSION>/dist/mermaid.esm.min.mjs';
    </script>
  </body>
</html>
```

## Notes:

An id attribute is also added to mermaid tags without one.

Mermaid can load multiple diagrams, in the same page.

> Try it out, save this code as HTML and load it using any browser.
> (Except Internet Explorer, please don't use Internet Explorer.)

## Composing a minimal install (`@mermaid-js/mermaid-base`)

Mermaid v13 replaces v12's `@mermaid-js/tiny` build with `@mermaid-js/mermaid-base`. Install `@mermaid-js/mermaid-base` and only the `@mermaid-js/diagram-*` packages your application uses:

```bash
npm install @mermaid-js/mermaid-base @mermaid-js/diagram-flowchart @mermaid-js/diagram-sequence
```

Register eager plugin objects, lazy `{ id, loader }` entries, or both via `mermaid.registerPlugins()`:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';

await mermaid.registerPlugins([
  flowchart,
  { id: 'sequence', loader: () => import('@mermaid-js/diagram-sequence') },
]);

const { svg } = await mermaid.render('diagram-1', 'flowchart LR\n  A --> B');
```

Any diagram type not registered via `registerPlugins()` is still detected and rejects with `MermaidError` (`code: 'UNSUPPORTED_DIAGRAM'`). If you already install `mermaid`, `mermaid/slim` exposes the exact same API as `@mermaid-js/mermaid-base`.

### Optional layouts and plugins

`mermaid` uses the built-in `layered` layout engine by default and ships zero third-party runtime dependencies. Optional layout engines (`@mermaid-js/layout-elk`, `@mermaid-js/layout-tidy-tree`, `@mermaid-js/layout-grid`) and optional extension plugins (`@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-html-labels`, `@mermaid-js/plugin-icons`, `@mermaid-js/plugin-interactions`, `@mermaid-js/plugin-math`) can either be registered explicitly on `mermaid` / `@mermaid-js/mermaid-base`, or used out of the box with `@mermaid-js/mermaid-max`:

```js
import mermaid from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';

mermaid.registerLayoutLoaders(elkLayouts);
const { svg } = await mermaid.render('diagram-1', '---\nconfig:\n  layout: elk\n---\nflowchart TD\n  A --> B');
```

See [Layouts](./layouts.md) and [Installation & Packages](../intro/installation.md) for details.

## Enabling Click Event and Tags in Nodes

A `securityLevel` configuration has to first be cleared. `securityLevel` sets the level of trust for the parsed diagrams and limits click functionality. It is a security measure, aimed at preventing malicious use.

**It is the site owner's responsibility to discriminate between trustworthy and untrustworthy user-bases and we encourage the use of discretion.**

## securityLevel

| Parameter     | Description                       | Type   | Required | Values                                     |
| ------------- | --------------------------------- | ------ | -------- | ------------------------------------------ |
| securityLevel | Level of trust for parsed diagram | String | Optional | 'sandbox', 'strict', 'loose', 'antiscript' |

Values:

- **strict**: (**default**) HTML tags in the text are encoded and click functionality is disabled.
- **antiscript**: HTML tags in text are allowed (only script elements are removed) and click functionality is enabled.
- **loose**: HTML tags in text are allowed and click functionality is enabled.
- **sandbox**: With this security level, all rendering takes place in a sandboxed iframe. This prevents any JavaScript from running in the context. This may hinder interactive functionality of the diagram, like scripts, popups in the sequence diagram, links to other tabs or targets, etc.

```note
With the default `securityLevel` (`strict`), tags in flowcharts are encoded as tags and clicking is disabled.
```

**If you are taking responsibility for the diagram source security you can set the `securityLevel` to a value of your choosing. This allows clicks and tags are allowed.**

**To change `securityLevel`, you have to call `mermaid.initialize`:**

```javascript
mermaid.initialize({
  securityLevel: 'loose',
});
```

### Labels out of bounds

If you use dynamically loaded fonts that are loaded through CSS, such as fonts, mermaid should wait for the whole page to load (dom + assets, particularly the fonts file).

```javascript
$(document).ready(function () {
  mermaid.initialize();
});
```

Not doing so will most likely result in mermaid rendering graphs that have labels out of bounds. The default integration in mermaid uses the window.load event to start rendering.

If your page has other fonts in its body those might be used instead of the mermaid font. Specifying the font in your styling is a workaround for this.

```css
pre.mermaid {
  font-family: 'trebuchet ms', verdana, arial;
}
```

### Using `mermaid.run`

`mermaid.run` is the preferred way to render DOM elements (`<pre class="mermaid">`). In CDN builds, `startOnLoad` defaults to `true` and runs automatically when the document finishes loading; on npm, `startOnLoad` defaults to `false`, so call `await mermaid.run()` directly or opt in with `mermaid.initialize({ startOnLoad: true })`.

You can customize that behavior by calling `await mermaid.run(<config>)`.

`mermaid.initialize({ startOnLoad: false })` prevents `mermaid.run` from being called automatically after load in CDN builds.

Render all elements with querySelector ".someOtherClass"

```js
mermaid.initialize({ startOnLoad: false });
await mermaid.run({
  querySelector: '.someOtherClass',
});
```

Render all elements passed as an array

```js
mermaid.initialize({ startOnLoad: false });
await mermaid.run({
  nodes: [document.getElementById('someId'), document.getElementById('anotherId')],
});
await mermaid.run({
  nodes: document.querySelectorAll('.yetAnotherClass'),
});
```

Render all `.mermaid` elements while suppressing any error

```js
mermaid.initialize({ startOnLoad: false });
await mermaid.run({
  suppressErrors: true,
});
```

### Calling `mermaid.init` - Deprecated

```warning
mermaid.init is deprecated in v10 and will be removed in a future release. Please use mermaid.run instead.
```

By default, `mermaid.init` will be called when the document is ready, finding all elements with
`class="mermaid"`. If you are adding content after mermaid is loaded, or otherwise need
finer-grained control of this behavior, you can call `init` yourself with:

- a configuration object
- some nodes, as
  - a node
  - an array-like of nodes
  - or W3C selector that will find your nodes

Example:

```javascript
mermaid.init({ noteMargin: 10 }, '.someOtherClass');
```

Or with no config object, and a jQuery selection:

```javascript
mermaid.init(undefined, $('#someId .yetAnotherClass'));
```

## Usage with webpack

mermaid fully supports webpack. Here is a [working demo](https://github.com/mermaidjs/mermaid-webpack-demo).

## API usage

Mermaid v13 provides three ways to render diagram text to an SVG string (in browsers, Node.js, Deno, or workers, without a DOM):

### 1. Async `render()`

Detects the diagram type, loads any needed diagram or plugin chunks, and returns `{ svg, width, height, warnings, bindFunctions? }`:

```js
import mermaid from 'mermaid';

const { svg } = await mermaid.render('graphDiv', 'flowchart TB\n  A --> B');
```

In a browser page with the CDN build:

```html
<script type="module">
  import mermaid from './mermaid.esm.mjs';
  mermaid.initialize({ startOnLoad: false });

  const drawDiagram = async function () {
    const element = document.querySelector('#graphDiv');
    const graphDefinition = 'flowchart TB\n  a --> b';
    const { svg } = await mermaid.render('graphDiv', graphDefinition);
    element.innerHTML = svg;
  };

  await drawDiagram();
</script>
```

### 2. `prepare()` then `renderSync()`

Parses the diagram text and loads every resource it needs asynchronously, then draws synchronously using the cached parse:

```js
import mermaid from 'mermaid';

const graphDefinition = 'flowchart TB\n  A --> B';
await mermaid.prepare(graphDefinition);

const { svg } = mermaid.renderSync(graphDefinition, { id: 'graphDiv' });
```

### 3. `preload()` then `renderSync()`

Loads known diagram types, layouts, themes, output formats, icon packs, math, or extensions once at startup, then renders synchronously on demand:

```js
import mermaid from 'mermaid';

await mermaid.preload({ types: ['flowchart', 'sequence'] });

const { svg } = mermaid.renderSync('flowchart TB\n  A --> B', { id: 'graphDiv' });
```

To determine the type of diagram present in a given text, you can utilize the `mermaid.detectType` function, as demonstrated in the example below.

```html
<script type="module">
  import mermaid from './mermaid.esm.mjs';
  const graphDefinition = `sequenceDiagram
    Pumbaa->>Timon:I ate like a pig.
    Timon->>Pumbaa:Pumbaa, you ARE a pig.`;
  try {
    const type = mermaid.detectType(graphDefinition);
    console.log(type); // 'sequence'
  } catch (error) {
    // UnknownDiagramError
  }
</script>
```

### Binding events

Sometimes the generated graph also has defined interactions like tooltip and click events. When using the API one must
add those events after the graph has been inserted into the DOM.

The example code below is an extract of what mermaid does when using the API. The example shows how it is possible to
bind events to an SVG when using the API for rendering.

```javascript
// Example of using the bindFunctions
const drawDiagram = async function () {
  element = document.querySelector('#graphDiv');
  const graphDefinition = 'graph TB\na-->b';
  const { svg, bindFunctions } = await mermaid.render('graphDiv', graphDefinition);
  element.innerHTML = svg;
  // This can also be written as `bindFunctions?.(element);` using the `?` shorthand.
  if (bindFunctions) {
    bindFunctions(element);
  }
};
```

1. The graph is generated using the render call.
2. After generation the render function calls the provided callback function, in this case it's called insertSvg.
3. The callback function is called with two parameters, the SVG code of the generated graph and a function. This function binds events to the SVG **after** it is inserted into the DOM.
4. Insert the SVG code into the DOM for presentation.
5. Call the binding function that binds the events.

## Example of a marked renderer

This is the renderer used for transforming the documentation from Markdown to html with mermaid diagrams in the html.

```javascript
const renderer = new marked.Renderer();
renderer.code = function (code, language) {
  if (code.match(/^sequenceDiagram/) || code.match(/^graph/)) {
    return '<pre class="mermaid">' + code + '</pre>';
  } else {
    return '<pre><code>' + code + '</code></pre>';
  }
};
```

Another example in CoffeeScript that also includes the mermaid script tag in the generated markup.

```coffee
marked = require 'marked'

module.exports = (options) ->
  hasMermaid = false
  renderer = new marked.Renderer()
  renderer.defaultCode = renderer.code
  renderer.code = (code, language) ->
    if language is 'mermaid'
      html = ''
      if not hasMermaid
        hasMermaid = true
        html += '<script src="'+options.mermaidPath+'"></script>'
      html + '<pre class="mermaid">'+code+'</pre>'
    else
      @defaultCode(code, language)

  renderer
```

## Advanced usage

### Syntax validation without rendering

The `mermaid.parse(text, parseOptions)` function validates graph definitions without rendering a graph.

The function `mermaid.parse(text, parseOptions)`, takes a text string as an argument and returns `{ diagramType: string }` if the definition follows mermaid's syntax.

If the definition is invalid, the function returns `false` if `parseOptions.suppressErrors` is set to `true`. Otherwise, it throws an error.

The parseError function will be called when the parse function throws an error. It will not be called if `parseOptions.suppressErrors` is set to `true`.

It is possible to override this function in order to handle the error in an application-specific way.

The code-example below in meta code illustrates how this could work:

```javascript
mermaid.parseError = function (err, hash) {
  displayErrorInGui(err);
};

const textFieldUpdated = async function () {
  const textStr = getTextFromFormField('code');

  if (await mermaid.parse(textStr)) {
    reRender(textStr);
  }
};

bindEventHandler('change', 'code', textFieldUpdated);
```

## Configuration

You can pass the required configuration to the `mermaid.initialize` call. This is the preferred way of configuring mermaid.
The list of configuration objects are described [in the mermaidAPI documentation](./setup/README.md).

```html
<script type="module">
  import mermaid from './mermaid.esm.mjs';
  let config = { startOnLoad: true, htmlLabels: true, flowchart: { useMaxWidth: false } };
  mermaid.initialize(config);
</script>
```

```note
This is the preferred way of configuring mermaid.
```

### The following methods are deprecated and are kept only for backwards compatibility.

## Using the mermaid object

It is possible to set some configuration via the mermaid object. The two parameters that are supported using this
approach are:

- mermaid.startOnLoad
- mermaid.htmlLabels

```javascript
mermaid.startOnLoad = true;
```

```warning
This way of setting the configuration is deprecated. Instead the preferred way is to use the initialize method. This functionality is only kept for backwards compatibility.
```

<!---
cspell:locale en,en-gb
cspell:ignore pumbaa
--->
