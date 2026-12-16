---
'@mermaid-js/plugin-html-labels': patch
---

fix: an HTML label no longer drops below its box and loses the bottom of its text on a page whose text is larger than the label's, as in wardley maps on a page with 16 px text (mermaid-js/mermaid#9341).
