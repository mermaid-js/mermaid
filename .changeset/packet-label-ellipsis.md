---
'@mermaid-js/diagram-packet': patch
---

fix: truncate overflowing packet field labels with an ellipsis (`…`) after shrinking to the bit-number size and expose the full text in a `<title>` on the field's `<rect class="packetBlock">`.
