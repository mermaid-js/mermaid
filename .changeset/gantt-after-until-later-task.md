---
'@mermaid-js/diagram-gantt': patch
---

fix: Gantt tasks with several `after` or `until` ids no longer ignore an id of a task defined further down, and unresolved dependency cycles emit a `GANTT_UNRESOLVED_TASK` warning
