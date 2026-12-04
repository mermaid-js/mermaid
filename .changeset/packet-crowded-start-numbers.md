---
'@mermaid-js/diagram-packet': patch
---

fix: packet bit numbers of adjacent one-bit fields no longer overlap; when two would meet, one is left out, so a run of one-bit fields shows every other number.
