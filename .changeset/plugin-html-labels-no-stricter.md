---
'@mermaid-js/plugin-html-labels': patch
---

fix: HTML labels are off under `securityLevel: 'stricter'`, which this plugin does not support. Labels are drawn as SVG text, no label image is loaded, and the render warns `HTML_LABELS_STRICTER` (D936).
