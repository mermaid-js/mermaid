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
  // 1) mermaid.mermaidAPI was removed in v13 (R-API-5).
  // 2) v13 does not set id={viewId} on the root <svg>, so fall back to container.querySelector("svg").
  const patches = [
    [
      "src/lib/util/mermaid.ts",
      "mermaid.mermaidAPI.defaultConfig",
      "mermaid.mermaidAPI?.defaultConfig",
    ],
    [
      "src/lib/util/renderView.ts",
      "let graphDiv = document.querySelector<SVGSVGElement>(`#${viewId}`);",
      "let graphDiv = document.querySelector<SVGSVGElement>(`#${viewId}`) ?? container.querySelector<SVGSVGElement>(\"svg\");",
    ],
  ];
  for (const [file, from, to] of patches) {
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    const patched = src.replace(from, to);
    if (patched !== src) fs.writeFileSync(file, patched);
  }
'

# Install dependencies (without frozen lockfile since mermaid packages are overridden locally).
pnpm install --no-frozen-lockfile --config.engine-strict=false

# Build the static site into mermaid-live-editor/docs
pnpm run build
