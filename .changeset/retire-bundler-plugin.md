---
'mermaid': patch
---

Breaking: `@mermaid-js/bundler-plugin` is retired; register plugins in code (D585). Remove `mermaid()` from your Vite, webpack, Rollup or esbuild config and pass each plugin's main export to `registerPlugins`; a diagram plugin still loads its diagram in its own chunk, on first use.
