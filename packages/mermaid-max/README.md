# @mermaid-js/mermaid-max

> [!NOTE]
> Mermaid v13 is published under the npm tag `v13-beta`.

Mermaid v13 with every public browser-compatible first-party plugin and layout engine pre-registered as a lazy loader:

- `@mermaid-js/plugin-hand-drawn` (`look: handDrawn`)
- `@mermaid-js/plugin-html-labels` (installed and off by default; enable with `initialize({ htmlLabels: true })`)
- `@mermaid-js/plugin-icons` (`fa:fa-…` labels and icon shapes, using icon packs registered by your app)
- `@mermaid-js/plugin-interactions` (click callbacks under `securityLevel: 'loose'`, actor menus, pie hover, JSON/YAML fold toggles)
- `@mermaid-js/plugin-math` (`$$…$$` TeX math)
- `@mermaid-js/layout-elk` (`layout: elk` and `elk.*`)
- `@mermaid-js/layout-tidy-tree` (`layout: tidy-tree`)
- `@mermaid-js/layout-grid` (`layout: grid`)

```bash
npm install @mermaid-js/mermaid-max@v13-beta --save-exact
```

```js
import mermaid from '@mermaid-js/mermaid-max';

const { svg } = await mermaid.render('id', 'flowchart LR\n  A[$$E=mc^2$$] --> B');
```

Each plugin and layout loads on first use, so rendering a plain diagram loads none of their bodies. Labels draw as SVG text by default, and `html` is listed in `secure` so diagram text cannot enable HTML labels; call `mermaid.initialize({ htmlLabels: true })` to opt in. `startOnLoad` is off by default from npm. Importing `@mermaid-js/mermaid-max` creates its own default instance and never modifies `mermaid`'s default instance.
