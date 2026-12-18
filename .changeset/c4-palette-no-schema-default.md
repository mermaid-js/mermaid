---
'@mermaid-js/core': patch
'@mermaid-js/diagram-c4': patch
'@mermaid-js/language-service': patch
---

fix: the 40 `c4.*` colour keys no longer document v12's palette as their default; the reference and the editor hover now say an unset key draws the theme's `c4<Group>BgColor`/`c4<Group>BorderColor` for the kind's group, which is what the runtime already drew (mermaid-js/mermaid#9269).
