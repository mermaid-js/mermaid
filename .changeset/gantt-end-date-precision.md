---
'@mermaid-js/diagram-gantt': patch
---

Fix gantt tasks drawn without a bar when their end date has a time that `dateFormat` leaves out, or leaves out one that it has, such as `2026-01-05` under `YYYY-MM-DD HH:mm`.
