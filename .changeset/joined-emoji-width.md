---
'@mermaid-js/core': patch
---

fix: an emoji sequence (emoji joined with U+200D, a flag, a keycap, an emoji with a skin tone) is measured as one glyph, 1 em wide, so labels with them are no longer too wide, and a wrapped label breaks only between sequences (mermaid-v13#1690).
