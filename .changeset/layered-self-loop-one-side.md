---
'@mermaid-js/core': patch
---

fix: under the `layered` layout, a node with a self-loop keeps the loop's room only on the side where the loop is drawn, not on both. The drawing is narrower in TB and BT, and shorter in LR and RL, by about the loop and its label, and a neighbour on the free side stands at the node spacing again. A group's loop and the `ascii` format keep the room on both sides (#1173).
