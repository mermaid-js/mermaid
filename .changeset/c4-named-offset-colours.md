---
'@mermaid-js/diagram-c4': patch
---

fix: a named colour in an `UpdateRelStyle` offset slot, as in `UpdateRelStyle(a, c, $offsetX="-40", $offsetY="60", $lineColor="blue", $textColor="red")`, now sets that colour. Before, the colour was lost and a warning named `NaN`, a value the author never wrote (#1542).
