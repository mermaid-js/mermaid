---
'@mermaid-js/diagram-gantt': patch
---

Fix gantt charts stretching to thousands of pixels wide when a task ends before its start, such as a task with `until` an unknown id; its label now sits beside its empty bar.
