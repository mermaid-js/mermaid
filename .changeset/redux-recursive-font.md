---
'@mermaid-js/core': patch
---

fix: the `redux`, `redux-color`, `redux-dark` and `redux-dark-color` themes draw in Recursive again, as in v12, when the page loads the font, and fall back to Arimo or Arial when it does not (D914)
