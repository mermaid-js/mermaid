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

# Resolve mermaid and every @mermaid-js/* package, direct or transitive, to the packed builds.
{
  echo
  echo "overrides:"
  for dir in "$PREVIEW_DIR"/*/; do
    name="$(node -p "require('${dir}package.json').name")"
    echo "  \"$name\": \"file:${dir%/}\""
  done
} >> pnpm-workspace.yaml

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
