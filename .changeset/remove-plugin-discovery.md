---
'mermaid': patch
'@mermaid-js/core': patch
---

refactor!: removed the `discovery` config key and the `mermaid/discovered` and `mermaid/node-scan` exports. `discovery` in a config is now an unknown key; the scan is in `@mermaid-js/plugin-autoload`. Plugins queued on `globalThis.mermaidPlugins` are now detected, and their extension hooks run, in the order the page queued them, not in package-name order; when two claim one id, the first one queued keeps it. A queued plugin that does not load in time is reported as `PLUGIN_SKIPPED`, and `PLUGIN_DISCOVERY_FAILED` is gone. A queue entry without `package` no longer logs a console warning.
