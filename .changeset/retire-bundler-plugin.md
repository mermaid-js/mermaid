---
'mermaid': patch
---

Breaking: `@mermaid-js/bundler-plugin` is retired; register plugins in code (D585). Remove `mermaid()` from your Vite, webpack, Rollup or esbuild config and call `await registerExternalDiagrams([box, interactions])` with each plugin's main export: a diagram package's lazy descriptor keeps its entry in its own chunk, loaded on first use (D586).
