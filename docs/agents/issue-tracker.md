# Issue tracker: GitHub and local Markdown

Use `mermaid-js/mermaid` for public bugs, feature requests and discussion. Use local files for agent work ([D928](../../v13/docs/decisions/D928.md)). Never create a GitHub issue, sub-issue or label just to coordinate agents.

## When a skill says "publish to the issue tracker"

- **Public report or request.** Follow the [GitHub conventions](#github-conventions) below. Keep `/triage` on GitHub. A small fix can go straight from an issue to a PR.
- **Spec or plan.** In the main checkout, use one folder per feature, `.scratch/<feature>/`. `/to-spec` writes `spec.md` with the goal, acceptance criteria and a link to the public issue if there is one. Add `plan.md` only for an integration strategy. Internal work can start here.
- **Implementation tasks.** `/to-tickets` writes one file per approved task at `issues/<NN>-<slug>.md` inside that folder. Number from `01`, blockers first. Use stable numbers within a feature. Keep live task status only in those files.
- **Investigation.** Use the [wayfinding operations](#wayfinding-operations) below. Keep handoffs and investigation notes in `notes/`.

## When a skill says "fetch the relevant ticket"

For a local task, `/implement` reads the file, its parent spec and its blockers. Resolve relative references from the file containing them. A local number such as `03` needs a feature folder. If a file is missing, recover the original path from the coordinator before proceeding. When resuming a spec, read the files in its `issues/` folder to find eligible tasks.

For `#<n>` or a GitHub URL, read the labels first: `gh issue view -R <owner>/<repo> <n> --json labels --jq '[.labels[].name]'`. `-R` is the repository the reference names (`mermaid-js/mermaid` for a bare `#<n>` here, `mermaid-js/mermaid-v13` for a [legacy reference](#existing-execution-tickets)); with the wrong one you check the labels of a different item. Stop at `vetting: blocked`, and at `vetting: needs human` unless a maintainer who has read the issue tells you to go on ([D965](../../v13/docs/decisions/D965.md)). Otherwise read the public issue and comments. Honor explicit repository names and [legacy references](#existing-execution-tickets). Never turn a local task number into a GitHub lookup.

## Claims and dependencies

Give each task enough context for a fresh session. Here is an example of `.scratch/swimlane-performance/issues/03-limit-work.md`.

```markdown
# Bound excessive layout work

Parent: ../spec.md
Blocked by: 01
Status: ready
Owner: unassigned
Branch: unassigned

Use the reproducer from 01 to check the work limit agreed in the spec.

## Acceptance criteria

- [ ] Excessive work stops with a diagnostic.
- [ ] Tests cover both sides of the limit.
- [ ] Ordinary diagrams keep their output.
```

When a skill asks for a `ready-for-agent` label on a local spec or task, skip the GitHub label. Initialize new implementation tasks with `Status: ready`.

One coordinator per feature owns claims and status changes. When working alone, you are the coordinator.

1. Read `Blocked by` as comma-separated numbers in the same folder, or `none`. Stop on duplicate numbers, missing blockers or cycles. A task is eligible only when it is `ready`, unassigned and every blocker is `done`.
2. Record `Owner`, `Branch` and `Status: claimed` before dispatch. Pass the absolute task path to the worker. Ignored files do not follow a branch into another worktree. Independent tasks may run in parallel.
3. Set `Status: in progress` when work starts and `Status: review` on handoff. Return failed reviews to `in progress`. Mark a task `done` only after checks pass, review is complete and the change is integrated. Recheck blockers after each integration.
4. On restart, read the same files and check the worker, worktree and branch against the integration branch. Resume live work. Before releasing an abandoned claim, preserve unfinished changes and check whether the work already landed. Clear the owner and branch when returning a task to `ready`.

## Wayfinding operations

`/wayfinder` keeps notes, decisions and open questions in `map.md`. Give each question a file under `questions/<NN>-<slug>.md` with a `Type` of `research`, `prototype`, `grilling` or `task`. Use the same eligibility and claim rules within `questions/`, omitting the branch for work without code. Take the first eligible question in map order. To resolve it, record the answer in the file, link to it from the map and set `Status: done`. Carry the answers into `spec.md` before splitting the implementation into tasks.

## Delivery

Open a draft PR against `develop` in `mermaid-js/mermaid` (D885). Include the problem, acceptance criteria and evidence so anyone can review it without local files. Keep private notes and paths out of commits and PRs. Use `Resolves #<n>` for a public issue the PR fixes, or `Part of #<n>` for partial work. Omit the issue line for internal work without a public issue.

Preserve lasting requirements, design decisions, tests and user documentation in the repository before retiring the local folder after merge. Git ignore rules provide no backup or access control.

## Existing execution tickets

Finish existing specs and tickets in `mermaid-js/mermaid-v13`. Read them with `gh issue view -R mermaid-js/mermaid-v13 <n> --comments` and cite them in full as `mermaid-js/mermaid-v13#<n>`. Close them by hand after merge with a comment linking the PR. Closing keywords do not work across repositories. A bare `#<n>` in an older commit, decision or changelog refers to that repository.

## GitHub conventions

Titles carry no `[v13]` prefix: v13 is the default ([D954](../../v13/docs/decisions/D954.md)). Assign an existing issue to yourself before any other write with `gh issue edit -R mermaid-js/mermaid <n> --add-assignee @me`. Pass `-R` to every `gh` call because a checkout can have several remotes. For `gh api` use `repos/<owner>/<repo>/...`. Substitute `-R mermaid-js/mermaid-v13` for existing execution tickets.

- **Create an issue**: `gh issue create -R mermaid-js/mermaid --title "..." --body "..."`. Use a heredoc for multi-line bodies. This bypasses the issue forms, so it sets neither the issue type nor `needs: triage`. Once the repository variable `LABELS_LIVE` is `true` (D954 migration step 2), add `--label "needs: triage"` and set the type: `gh api -X PATCH repos/mermaid-js/mermaid/issues/<n> -f type=Bug` (or `Feature`, `Task`). Before that, the new labels don't exist on GitHub, so leave both off.
- **Read an issue**: `gh issue view -R mermaid-js/mermaid <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list -R mermaid-js/mermaid --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters. Add `--search '-label:"vetting: blocked" -label:"vetting: needs human"'` so that the list holds no issue an agent must not read.
- **Comment on an issue**: `gh issue comment -R mermaid-js/mermaid <number> --body "..."`
- **Apply / remove labels**: `gh issue edit -R mermaid-js/mermaid <number> --add-label "..."` / `--remove-label "..."`. Use only the labels in [triage-labels.md](triage-labels.md), which is generated from `.github/labels.yml`. Never create a label on GitHub. A label added to the labels file appears on GitHub only when the sync applies changes, which it does only after the migration (it reports, for now). Until then, ask the maintainer to create it.
- **Close**: `gh issue close -R mermaid-js/mermaid <number> --comment "..."`

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if this repo treats external PRs as feature requests; `/triage` reads this flag.)_

When set to `yes`, PRs run through the same labels and states as issues, using the `gh pr` equivalents:

- **Read a PR**: `gh pr view -R mermaid-js/mermaid <number> --comments` and `gh pr diff -R mermaid-js/mermaid <number>` for the diff.
- **List external PRs for triage**: `gh api --paginate 'repos/mermaid-js/mermaid/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`.
- **Comment / label / close**: `gh pr comment -R mermaid-js/mermaid`, `gh pr edit -R mermaid-js/mermaid --add-label`/`--remove-label`, `gh pr close -R mermaid-js/mermaid`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: resolve with `gh pr view -R mermaid-js/mermaid 42` and fall back to `gh issue view -R mermaid-js/mermaid 42`.
