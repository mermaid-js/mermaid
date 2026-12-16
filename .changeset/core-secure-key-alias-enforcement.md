---
'@mermaid-js/core': patch
---

fix(core): enforce `secure` config keys before plugin alias rewriting and propagate aliased secure keys to their target keys, preventing diagram front matter and directives from bypassing integrator `secure` policies (including section-scoped aliases and appearance keys).
