# Issue tracker: GitHub

v13 uses two GitHub issue trackers. Use the `gh` CLI for all operations.

- **`mermaid-js/mermaid`** holds bug reports from users and feature issues, including the team's own. Start v13 titles with `[v13]` (the v12 issues share the repository). This is the default: the commands below use it.
- **`mermaid-js/mermaid-v13`** holds execution work only: the spec of a feature that is being implemented and its implementation tickets, as sub-issues with native blocking links and `model:` labels. The code and the PRs are not there; they are on the `develop` branch of `mermaid-js/mermaid` (D885). The repo is kept unarchived for this. A spec starts with `Implements mermaid-js/mermaid#<feature>`. For these issues, run the same commands with `-R mermaid-js/mermaid-v13`.

v13 was developed in `mermaid-js/mermaid-v13` before it moved, so a bare `#<n>` in an older commit, decision or changelog means an issue there. In new commits and PRs, cite an execution ticket in full: `mermaid-js/mermaid-v13#<n>`. PRs target `develop` of `mermaid-js/mermaid` (D885), and closing keywords do not work across repositories, so close an execution ticket by hand after its merge, with a comment.

**Always pass `-R`** (`-R mermaid-js/mermaid`, or `-R mermaid-js/mermaid-v13` for execution tickets; with `gh api`, use `repos/<owner>/<repo>/...`). A checkout can have several GitHub remotes (`mermaid-js`, `upstream`, `origin` = `Mermaid-Chart/mermaid-v13`), so `gh`'s automatic repo detection is not safe.

## Conventions

- **Create an issue**: `gh issue create -R mermaid-js/mermaid --title "[v13] ..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view -R mermaid-js/mermaid <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list -R mermaid-js/mermaid --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Make an issue a sub-issue of a parent**: `gh issue create -R mermaid-js/mermaid --parent <parent> ...`, or `gh issue edit -R mermaid-js/mermaid <parent> --add-sub-issue <child>` afterwards (`gh` 2.94+). Older `gh`: `gh api --method POST repos/mermaid-js/mermaid/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (database id, as in **Blocking** below). Without sub-issues, put `Part of #<parent>` at the top of the child body.
- **Comment on an issue**: `gh issue comment -R mermaid-js/mermaid <number> --body "..."`
- **Apply / remove labels**: `gh issue edit -R mermaid-js/mermaid <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close -R mermaid-js/mermaid <number> --comment "..."`

Do not rely on `gh` inferring the repo from `git remote -v` here; see the note at the top.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view -R mermaid-js/mermaid <number> --comments` and `gh pr diff -R mermaid-js/mermaid <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/mermaid-js/mermaid/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment -R mermaid-js/mermaid`, `gh pr edit -R mermaid-js/mermaid --add-label`/`--remove-label`, `gh pr close -R mermaid-js/mermaid`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view -R mermaid-js/mermaid 42` and fall back to `gh issue view -R mermaid-js/mermaid 42`.

## When a skill says "publish to the issue tracker"

Create a GitHub issue.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue** above.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a single issue with **child** issues as tickets.

- **Map**: a single issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. `gh issue create -R mermaid-js/mermaid --label wayfinder:map`.
- **Child ticket**: an issue linked to the map as a GitHub sub-issue (see **Make an issue a sub-issue of a parent**). Where sub-issues aren't enabled, add the child to a task list in the map body and put `Part of #<map>` at the top of the child body. Labels: `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, the ticket is assigned to the driving dev.
- **Blocking**: GitHub's **native issue dependencies**, the canonical, UI-visible representation. Add an edge with `gh api --method POST repos/mermaid-js/mermaid/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, where `<blocker-db-id>` is the blocker's numeric **database id** (`gh api repos/mermaid-js/mermaid/issues/<n> --jq .id`, _not_ the `#number` or `node_id`). GitHub reports `issue_dependencies_summary.blocked_by` (open blockers only, the live gate). Where dependencies aren't available, fall back to a `Blocked by: #<n>, #<n>` line at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Frontier query**: list the map's open children (`gh issue list -R mermaid-js/mermaid --state open`, scoped to the map's sub-issues / task list), drop any with an open blocker (`issue_dependencies_summary.blocked_by > 0`, or an open issue in the `Blocked by` line) or an assignee; first in map order wins.
- **Claim**: `gh issue edit -R mermaid-js/mermaid <n> --add-assignee @me`, the session's first write.
- **Resolve**: `gh issue comment -R mermaid-js/mermaid <n> --body "<answer>"`, then `gh issue close -R mermaid-js/mermaid <n>`, then append a context pointer (gist + link) to the map's Decisions-so-far.
