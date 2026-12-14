---
description: 'A beginner’s guide to Mermaid: write your first diagram, use the Live Editor, and add Mermaid to a web page or app with the JavaScript API.'
outline: 'deep' # shows all h3 headings in outline in Vitepress
---

# Mermaid User Guide

## Mermaid is composed of three parts

1. Deployment
2. Syntax
3. Configuration

This section talks about the different ways to **deploy** Mermaid.

If you are a beginner:

- Check out the [Diagram Syntax](syntax-reference.md) page
- Check out the [Tutorials](../ecosystem/tutorials.md) page

## Ways to use Mermaid

1. [Using the Mermaid Live Editor](getting-started.md#_1-using-the-mermaid-live-editor)
2. [Using the Mermaid Chart Editor](getting-started.md#_2-using-the-mermaid-chart-editor)
3. [Using Mermaid Plugins and Integrations](getting-started.md#_3-using-mermaid-plugins)
4. [Calling the Mermaid JavaScript API](getting-started.md#_4-calling-the-mermaid-javascript-api)
5. [Adding Mermaid as a dependency](getting-started.md#_5-adding-mermaid-as-a-dependency)

To learn more, visit the [Usage](../config/usage.md) page.

## 1. Using the Mermaid Live Editor

Available at the [Mermaid Live Editor](https://mermaid.live) website.

### Features

<br />

#### • Diagram Code

In the `Code` panel, write or edit Mermaid code, and instantly `Preview` the rendered result in the diagram panel.

Here is an example of Mermaid code and its rendered result:

```mermaid-example
graph TD
    A[Enter Chart Definition] --> B(Preview)
    B --> C{decide}
    C --> D[Keep]
    C --> E[Edit Definition]
    E --> B
    D --> F[Save Image and Code]
    F --> B
```

<br />

#### • Configurations

Configuration options are available in the `Configuration` panel. The options are applied to the diagram in the `Preview` panel.

To learn more, visit the [Configuration Reference](../config/setup/README.md) page

![Code,Config and Preview](./img/Code-Preview-Config.png)

<br />

#### • Editing History

Your code will be autosaved and appear in the `Timeline` tab of the `History` section. Edits are saved every minute and only the last 30 edits are viewable.

Alternatively, you can manually save code by clicking on the `Save` icon from the `History` section.

```note
History is stored in the browser storage only.
```

<br />

#### • Saving a diagram

There are multiple ways of saving your diagram from the `Actions` section:

- export PNG
- export SVG
- export as Markdown

![Flowchart](./img/Live-Editor-Choices.png)

<br />

#### • Editing your diagrams

To edit your diagram, you can copy paste existing Mermaid diagram code into the `Code` section of the `Live Editor`.

Or:

- create a new diagram from scratch
- use a Sample Diagram from the `Sample Diagrams` section

<br />

#### • Loading from Gists

The Gist you create should have a `code.mmd` file and optionally a `config.json`, similar to this [example](https://gist.github.com/sidharthv96/6268a23e673a533dcb198f241fd7012a).

```note
To learn about Gists, visit the GitHub documentation page on [Creating gists](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists).
```

Once you have created a Gist, copy paste the Gist URL into the respective field in the `Actions` section and click on the `Load Gist` button.

Here is an example of a Gist being loaded into the Editor:

<https://mermaid.live/edit?gist=https://gist.github.com/sidharthv96/6268a23e673a533dcb198f241fd7012a>

And, here is the diagram view from the above example:

<https://mermaid.live/view?gist=https://gist.github.com/sidharthv96/6268a23e673a533dcb198f241fd7012a>

## 2. Using the Mermaid Chart Editor

Available at the [Mermaid Chart](https://mermaid.ai/) website.

Mermaid Chart is a web-based diagram editor that allows you to create and edit diagrams in your browser. It is built by the team behind Mermaid.

Features include:

- AI diagramming
- Collaboration & multi-user editing
- Storage
- and more

To learn more, visit the [Mermaid Chart page](/ecosystem/mermaid-chart.html) in the Ecosystem section of the documentation.

Or go to the [Mermaid Chart website](https://mermaid.ai/app/sign-up) to sign up for a Free account.

## 3. Using Mermaid Plugins

### Mermaid Plugins

You can generate Mermaid diagrams from within popular applications using plug-ins.

For a list of Mermaid Plugins and Integrations, visit the [Integrations page](../ecosystem/integrations-community.md).

### Mermaid Chart Plugins

Mermaid Chart plugins are available for:

- [ChatGPT](https://mermaid.ai/docs/plugins/mermaid-chart-gpt)
- [JetBrains IDE](https://mermaid.ai/docs/plugins/jetbrains-ide)
- [Microsoft PowerPoint](https://mermaid.ai/docs/plugins/microsoft-powerpoint)
- [Microsoft Word](https://mermaid.ai/docs/plugins/microsoft-word)
- [Visual Studio Code](https://mermaid.ai/docs/plugins/visual-studio-code)

To learn more, visit the [Mermaid Chart Plugins](https://mermaid.ai/plugins) page.

### Native Mermaid Support

For apps that support markdown (e.g. [GitHub](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams) and [GitLab](https://handbook.gitlab.com/handbook/tools-and-tips/mermaid/)), you can add Mermaid diagrams by making a `mermaid` code block.

````markdown
The following code-block will be rendered as a Mermaid diagram:

```mermaid
flowchart LR
  A --> B
```
````

## 4. Calling the Mermaid JavaScript API

This method can be used with any common web server like `Apache`, `IIS`, `Nginx`, and `Node Express`.

You will also need a text editing tool like `Notepad++` to generate an `html` file. It is then deployed by a web browser, i.e. `Firefox`, `Chrome`, `Safari`.

```note
Internet Explorer is not supported.
```

The API works by pulling rendering instructions from the source `mermaid.js` in order to render diagrams on the page.

### Requirements for the Mermaid API

When writing the `html` file, we give two instructions inside the `html code` to the `web browser`:

a. The Mermaid code for the diagram we want to create.

b. The importing of the Mermaid library through the `mermaid.esm.mjs` or `mermaid.esm.min.mjs`, and the `mermaid.initialize()` call, which dictates the appearance of diagrams and also starts the rendering process.

#### Examples

- This is an example of an embedded Mermaid diagram definition inside a `<pre class="mermaid">`:

```html
<body>
  Here is a mermaid diagram:
  <pre class="mermaid">
        graph TD
        A[Client] --> B[Load Balancer]
        B --> C[Server01]
        B --> D[Server02]
  </pre>
</body>
```

```note
Every Mermaid chart/graph/diagram definition should have separate `<pre>` tags.
```

- This is an example of a Mermaid import and the `mermaid.initialize()` call.

```note
A `mermaid.initialize()` call takes all the definitions contained within `<pre class="mermaid">` tags and renders them into diagrams.
```

```html
<body>
  <script type="module">
    import mermaid from '<CDN_URL>/mermaid@<MERMAID_VERSION>/dist/mermaid.esm.min.mjs';
    mermaid.initialize({ startOnLoad: true });
  </script>
</body>
```

```note
Rendering in Mermaid is initialized by the `mermaid.initialize()` call. However, doing the opposite lets you control when it starts looking for `<pre>` tags inside the web page with `mermaid.initialize()`. This is useful when you think that not all `<pre>` tags may have loaded on the execution of `mermaid.esm.min.mjs` file.
```

`startOnLoad` is one of the parameters that can be defined by `mermaid.initialize()`. It is **`true` by default in CDN builds** and **`false` by default when installed from npm** (call `render()`, `run()`, or `initialize({ startOnLoad: true })` in bundled apps).

| Parameter   | Description                       | Type    | Values      |
| ----------- | --------------------------------- | ------- | ----------- |
| startOnLoad | Toggle for Rendering upon loading | Boolean | true, false |

In this example, Mermaid is loaded from a CDN using the recommended lazy ES module entry (`mermaid.esm.min.mjs`):

```html
<html>
  <body>
    Here is one mermaid diagram:
    <pre class="mermaid">
            graph TD
            A[Client] --> B[Load Balancer]
            B --> C[Server1]
            B --> D[Server2]
    </pre>

    And here is another:
    <pre class="mermaid">
            graph TD
            A[Client] -->|tcp_123| B
            B(Load Balancer)
            B -->|tcp_456| C[Server1]
            B -->|tcp_456| D[Server2]
    </pre>

    <script type="module">
      import mermaid from '<CDN_URL>/mermaid@<MERMAID_VERSION>/dist/mermaid.esm.min.mjs';
      mermaid.initialize({ startOnLoad: true });
    </script>
  </body>
</html>
```

In this example, `mermaid.js` is referenced in `src` as a separate JavaScript file:

```html
<html lang="en">
  <head>
    <meta charset="utf-8" />
  </head>
  <body>
    <pre class="mermaid">
            graph LR
            A --- B
            B-->C[fa:fa-ban forbidden]
            B-->D(fa:fa-spinner);
    </pre>
    <pre class="mermaid">
            graph TD
            A[Client] --> B[Load Balancer]
            B --> C[Server1]
            B --> D[Server2]
    </pre>
    <script type="module">
      import mermaid from 'The/Path/In/Your/Package/mermaid.esm.mjs';
      mermaid.initialize({ startOnLoad: true });
    </script>
  </body>
</html>
```

If your CDN page uses optional plugins (math, icons, hand-drawn look, HTML labels, click callbacks, or `elk` / `tidy-tree` / `grid` layouts), load `@mermaid-js/mermaid-max` instead:

```html
<script type="module">
  import mermaid from '<CDN_URL>/@mermaid-js/mermaid-max@<MERMAID_VERSION>/dist/mermaid-max.esm.min.mjs';
</script>
```

```note
For backwards compatibility with existing `<script>` tags, `file://` pages, or hosts that cannot load ES modules, `mermaid` also ships a single-file classic bundle (`dist/mermaid.min.js`) containing all first-party diagrams and no plugins. New pages should use `mermaid.esm.min.mjs` above.
```

##### Custom fonts

Mermaid comes with some default recommended fonts that you can setup on your
page as well.

See [Usage § Fonts](../config/usage.md#fonts) for full details.

```html
<html>
  <head>
    <link rel="stylesheet" href="<CDN_URL>/@fontsource/open-sans@5/400.css" />
    <link rel="stylesheet" href="<CDN_URL>/@fontsource/open-sans@5/400-italic.css" />
    <link rel="stylesheet" href="<CDN_URL>/@fontsource-variable/recursive@5/index.css" />
  </head>
  <body>
    Here is one mermaid diagram using the `redux-dark` theme:

    <pre class="mermaid">
      ---
      config:
        theme: redux-dark
      ---
      flowchart
            A[Client] --> B[Load Balancer]
            B --> C[Server1]
            B --> D[Server2]
    </pre>

    <script type="module">
      import mermaid from '<CDN_URL>/mermaid@<MERMAID_VERSION>/dist/mermaid.esm.min.mjs';
      mermaid.initialize({ startOnLoad: true });
    </script>
  </body>
</html>
```

## 5. Adding Mermaid as a dependency

Below are the steps for adding Mermaid as a dependency:

1. Install [Node.js](https://nodejs.org/) v20 or higher (LTS recommended).

```note
To learn more about downloading and installing `Node.js` and `npm`, visit the [npm Docs website](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm).
```

2. Add Mermaid using your preferred package manager:

   ```bash
   npm install mermaid
   ```

   - **Yarn:** `yarn add mermaid`
   - **pnpm:** `pnpm add mermaid`

   > **v13 beta:** While v13 is in beta (`mermaid@latest` is v12), install with `@v13-beta` (e.g. `npm install mermaid@v13-beta`, `@mermaid-js/mermaid-base@v13-beta`, or `@mermaid-js/mermaid-max@v13-beta`).

3. Choose a different distribution tier if you need a smaller install or full v12 plugin parity:

   | Package | What it includes | When to use it |
   | --- | --- | --- |
   | `@mermaid-js/mermaid-base` | Public API (`mermaid`, `createMermaid`, `render`, `prepare`, `renderSync`, `preload`, `run`, `mount`, `registerPlugins`), registry, detectors, and DOM adapter — no diagram packages bundled | Minimal install and bundle with only the diagram packages you register via `registerPlugins()` |
   | `mermaid` *(recommended)* | `@mermaid-js/mermaid-base` plus all 34 first-party diagram types and built-in layouts (`layered`, `tree`, `compass`, `swimlane`), with zero third-party runtime dependencies | Default choice for most websites, apps, and servers |
   | `@mermaid-js/mermaid-max` | Everything in `mermaid` plus all 8 first-party browser plugins and optional layouts (`hand-drawn`, `html-labels`, `icons`, `interactions`, `math`, `elk`, `tidy-tree`, `grid`), loaded lazily on first use | Full v12 feature parity from a single import |

   When installed from npm, `startOnLoad` defaults to `false`, so importing Mermaid runs nothing until you call `mermaid.render()`, `mermaid.run()`, or `mermaid.initialize({ startOnLoad: true })`. See [Installation & Packages](installation.md) for the three ways to render (`render()`, `prepare()` + `renderSync()`, and `preload()` + `renderSync()`) and the compose-from-base recipe.

4. To add Mermaid as a dev dependency instead, append the dev flag:

   **npm:** `npm install --save-dev mermaid`

   **yarn:** `yarn add --dev mermaid`

   **pnpm:** `pnpm add --save-dev mermaid`

## Closing note

```note
Comments from Knut Sveidqvist, creator of Mermaid:

- In early versions of Mermaid, the `<script>` tag was invoked in the `<head>` part of the web page. Nowadays, we can place it in the `<body>` as seen above. Older parts of the documentation frequently reflect the previous way, which still works.
```
