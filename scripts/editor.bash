#!/usr/bin/env bash

# Fail on errors
set -euxo pipefail
export COREPACK_ENABLE_STRICT='0'

# Increase heap size
export NODE_OPTIONS="--max_old_space_size=4096"

# Append commit hash to mermaid version when building on Netlify (or when COMMIT_REF is set)
if [ -n "${COMMIT_REF:-}" ]; then
  node -e '
    const fs = require("node:fs");
    const path = "packages/mermaid/package.json";
    const pkg = JSON.parse(fs.readFileSync(path, "utf8"));
    const sha = process.env.COMMIT_REF.slice(0, 7);
    if (!pkg.version.includes("+")) {
      pkg.version = `${pkg.version}+${sha}`;
      fs.writeFileSync(path, JSON.stringify(pkg, null, 2) + "\n");
    }
  '
  pnpm release:sync-version
fi

# Build all workspace packages and pack published packages (resolving workspace:* ranges
# and stripping the workspace-only mermaid-source export condition).
pnpm build
PREVIEW_DIR="$(mktemp -d)"
trap 'rm -rf "$PREVIEW_DIR"' EXIT
pnpm release:preview "$PREVIEW_DIR"

# Always use a fresh shallow clone so Netlify's build cache never leaves a stale checkout.
rm -rf mermaid-live-editor
git clone --depth 1 --single-branch https://github.com/mermaid-js/mermaid-live-editor.git
cd mermaid-live-editor
rm -rf docs/

# Ensure pnpm treats mermaid-live-editor as its own workspace root, not part of the parent repo.
touch pnpm-workspace.yaml

# Point mermaid and every locally built @mermaid-js/* package at the packed preview directories
PREVIEW_DIR="$PREVIEW_DIR" node -e '
  const fs = require("node:fs");
  const path = require("node:path");
  const previewDir = process.env.PREVIEW_DIR;
  const overrides = {};
  for (const entry of fs.readdirSync(previewDir)) {
    const dir = path.join(previewDir, entry);
    const pkgPath = path.join(dir, "package.json");
    if (!fs.existsSync(pkgPath)) continue;
    const { name } = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    overrides[name] = `file:${dir}`;
  }
  const editorPkgPath = "package.json";
  const editorPkg = JSON.parse(fs.readFileSync(editorPkgPath, "utf8"));
  for (const field of ["dependencies", "devDependencies"]) {
    if (!editorPkg[field]) continue;
    for (const [name, target] of Object.entries(overrides)) {
      if (name in editorPkg[field]) {
        editorPkg[field][name] = target;
      }
    }
  }
  // Satisfy peerDependencies on @mermaid-js/core and @mermaid-js/shared from local builds
  // instead of letting autoInstallPeers pull older published versions from npm.
  for (const peer of ["@mermaid-js/core", "@mermaid-js/shared"]) {
    if (overrides[peer]) {
      editorPkg.dependencies[peer] = overrides[peer];
    }
  }
  fs.writeFileSync(editorPkgPath, JSON.stringify(editorPkg, null, 2) + "\n");
  // pnpm >= 11 only reads overrides from pnpm-workspace.yaml.
  const overrideLines = Object.entries(overrides).map(
    ([name, target]) => `  ${JSON.stringify(name)}: ${JSON.stringify(target)}`
  );
  fs.appendFileSync("pnpm-workspace.yaml", `\noverrides:\n${overrideLines.join("\n")}\n`);

  // Guard v12-only assumptions in mermaid-live-editor until updated upstream:
  // 1) mermaid.mermaidAPI was removed in v13 (R-API-5); use CORE_DEFAULTS from
  //    @mermaid-js/core/config so sanitizeConfig keeps the core secure-key list.
  // 2) v13 does not set id={viewId} on the root <svg>, so fall back to container.querySelector("svg").
  // 3) zenuml is a first-party diagram in v13, so registering the v12 @mermaid-js/mermaid-zenuml
  //    plugin throws and rejects every render; drop the registration.
  const mermaidUtilPath = "src/lib/util/mermaid.ts";
  if (fs.existsSync(mermaidUtilPath)) {
    const src = fs.readFileSync(mermaidUtilPath, "utf8");
    let replaced = src.replace(
      /export const defaultMermaidConfig =[\s\S]*?;/,
      "export const defaultMermaidConfig = CORE_DEFAULTS;"
    );
    if (replaced !== src && !replaced.includes("@mermaid-js/core/config")) {
      replaced = `import { CORE_DEFAULTS } from '\''@mermaid-js/core/config'\'';\n${replaced}`;
    }
    replaced = replaced
      .replace(/^import \w+ from ["'\'']@mermaid-js\/mermaid-zenuml["'\''];\n/m, "")
      .replace(/mermaid\.registerExternalDiagrams\(\[zenuml\]\)/, "Promise.resolve()");
    if (replaced !== src) fs.writeFileSync(mermaidUtilPath, replaced);
  }
  const renderViewPath = "src/lib/util/renderView.ts";
  if (fs.existsSync(renderViewPath)) {
    const src = fs.readFileSync(renderViewPath, "utf8");
    const patched = src.replace(
      "let graphDiv = document.querySelector<SVGSVGElement>(`#${viewId}`);",
      "let graphDiv = document.querySelector<SVGSVGElement>(`#${viewId}`) ?? container.querySelector<SVGSVGElement>(\"svg\");"
    );
    if (patched !== src) fs.writeFileSync(renderViewPath, patched);
  }
'

# Install dependencies (without frozen lockfile since mermaid packages are overridden locally).
pnpm install --no-frozen-lockfile

# Build the static site into mermaid-live-editor/docs
pnpm run build

# Build the v13 VitePress docs under the /docs/ subpath of the same Netlify deploy
cd ..
# packages/docs is its own pnpm workspace with its own lockfile. It links ../mermaid, so the
# install changes no tracked file.
pnpm -C packages/docs install --frozen-lockfile --config.confirmModulesPurge=false
DOCS_ORIGIN="${DEPLOY_PRIME_URL:-https://mermaid.js.org}"
# Only the production deploy reports to the production Plausible site. A preview reports
# under its own host, which Plausible does not know and drops.
if [ "${CONTEXT:-}" != "production" ]; then
  DOCS_PREVIEW_HOST="${DOCS_ORIGIN#*://}"
  export DOCS_PLAUSIBLE_DOMAIN="${DOCS_PREVIEW_HOST%%/*}"
fi
# The contributors list comes from the GitHub API without a token. A rate limit there must not
# fail the live editor's deploy: the build then lists the team only.
DOCS_CONTRIBUTORS_OPTIONAL=1 \
  DOCS_SITE_URL="${DOCS_ORIGIN%/}/docs/" DOCS_HOSTNAME="mermaid.js.org" pnpm -C packages/docs run build
rm -rf mermaid-live-editor/docs/docs
cp -R packages/docs/.vitepress/dist mermaid-live-editor/docs/docs
# The docs build writes 301 rules for its moved pages. Netlify reads `_redirects` only at the
# root of the published folder, and before the redirects in netlify.toml. The docs rules go
# first, so a catch-all rule of the live editor cannot answer for a docs page.
DOCS_REDIRECTS="$(mktemp)"
{
  cat packages/docs/.vitepress/dist/_redirects
  echo
  if [ -f mermaid-live-editor/docs/_redirects ]; then cat mermaid-live-editor/docs/_redirects; fi
} > "$DOCS_REDIRECTS"
mv "$DOCS_REDIRECTS" mermaid-live-editor/docs/_redirects
# The copy inside the docs folder is not read by Netlify and would be served as a file.
rm -f mermaid-live-editor/docs/docs/_redirects
