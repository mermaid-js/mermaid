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
  delete editorPkg.packageManager;
  editorPkg.pnpm = {
    ...editorPkg.pnpm,
    overrides: {
      ...(editorPkg.pnpm?.overrides ?? {}),
      ...overrides,
    },
  };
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

  // Guard v12-only assumptions in mermaid-live-editor until updated upstream:
  // 1) mermaid.mermaidAPI was removed in v13 (R-API-5); use CORE_DEFAULTS from
  //    @mermaid-js/core/config so sanitizeConfig keeps the core secure-key list.
  // 2) v13 does not set id={viewId} on the root <svg>, so fall back to container.querySelector("svg").
  const mermaidUtilPath = "src/lib/util/mermaid.ts";
  if (fs.existsSync(mermaidUtilPath)) {
    const src = fs.readFileSync(mermaidUtilPath, "utf8");
    const replaced = src.replace(
      /export const defaultMermaidConfig =[\s\S]*?;/,
      "export const defaultMermaidConfig = CORE_DEFAULTS;"
    );
    if (replaced !== src) {
      const withImport = replaced.includes("@mermaid-js/core/config")
        ? replaced
        : `import { CORE_DEFAULTS } from '\''@mermaid-js/core/config'\'';\n${replaced}`;
      fs.writeFileSync(mermaidUtilPath, withImport);
    }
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
node -e '
  const fs = require("node:fs");
  const pkgPath = "packages/docs/package.json";
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg.dependencies?.mermaid === "workspace:^") {
    pkg.dependencies.mermaid = "link:../mermaid";
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  }
'
pnpm -C packages/docs install --ignore-workspace --no-frozen-lockfile --config.confirmModulesPurge=false
# build-no-prefetch skips GitHub contributor fetching; provide an empty fallback on clean checkouts.
if [ ! -f packages/docs/.vitepress/contributor-names.json ]; then
  printf '[]\n' > packages/docs/.vitepress/contributor-names.json
fi
DOCS_ORIGIN="${DEPLOY_PRIME_URL:-https://mermaid.js.org}"
DOCS_SITE_URL="${DOCS_ORIGIN%/}/docs/" DOCS_HOSTNAME="mermaid.js.org" pnpm -C packages/docs run build-no-prefetch
rm -rf mermaid-live-editor/docs/docs
cp -R packages/docs/.vitepress/dist mermaid-live-editor/docs/docs
