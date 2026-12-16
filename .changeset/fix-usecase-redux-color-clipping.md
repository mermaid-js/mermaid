---
'@mermaid-js/mermaid-base': patch
---

fix: wait for declared `@font-face` web fonts matching a diagram's resolved font stack during `render()`, `run()` and `prepare()` so browser label measurement uses the loaded font (such as Recursive under `redux` / `redux-color`) instead of clipping text measured with a narrower fallback (#9379).
