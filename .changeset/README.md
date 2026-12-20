# Changesets

Mermaid v13 versions and publishes its packages with [Changesets](https://github.com/changesets/changesets). Each package has its own version. A release goes out from `master`.

- **In a PR:** run `pnpm changeset`, pick the packages whose code you changed, choose `patch`, and write one changelog line for users.
- **Releasing:** see [v13/docs/RELEASING.md](../v13/docs/RELEASING.md).

Don't edit versions or `pre.json` by hand, and don't run `changeset pre enter`: only release versions are published.
