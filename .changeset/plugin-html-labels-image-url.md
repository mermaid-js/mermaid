---
'@mermaid-js/plugin-html-labels': patch
---

feat: sanitize HTML label `src` attributes with `checkImageUrl` and `href` with `checkUrl`, allowing inline raster `data:image/*` (`png`, `jpeg`, `gif`, `webp`) images under `stricter`, stripping external `https://` `<img src>` with `URL_REFUSED` under `stricter`, and refusing `data:image/svg+xml` at every security level (D849).
