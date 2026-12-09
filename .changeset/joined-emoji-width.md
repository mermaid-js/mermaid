---
'@mermaid-js/core': patch
---

fix: an emoji sequence (emoji joined with U+200D, a flag, a keycap, an emoji with a skin tone, a symbol with U+FE0F) is measured as one glyph, 1 em wide (1.2 em in monospace) when it starts with an emoji or with a symbol that has U+FE0F or a skin tone, so labels with them are no longer too wide, and a wrapped label breaks only between sequences (D901, mermaid-v13#1690).
