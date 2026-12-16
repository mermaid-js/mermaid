---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
---
perf: flowchart rendering is about 1% faster again. The label handler tests a label's last character on its own, a node's box sizes are compared before its shape is looked up, and the directives above the front matter are read without copying the matches. Rendered output is unchanged.
Flowchart rendering is about 1% faster again: the label handler tests a label's last character on its own, a node's box sizes are compared before its shape is looked up, and the directives above the front matter are read without copying the pattern's matches. Output is unchanged.
