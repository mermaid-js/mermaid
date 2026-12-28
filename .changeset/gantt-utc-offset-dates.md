---
'@mermaid-js/diagram-gantt': patch
---

fix: Gantt dates with a UTC offset (`Z` or `ZZ` in `dateFormat`) are accepted when the offset differs from the local time zone
