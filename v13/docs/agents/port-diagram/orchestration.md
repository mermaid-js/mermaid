# Orchestrating a port spec with agents

This file is for runs where one orchestrating session implements a whole v13 spec with one agent per ticket. It records what M1 taught about such runs (`v13/docs/retros/M1.md`).

## Where things live

- **Code:** the `develop` branch of `mermaid-js/mermaid` (D885). Branches and PRs go there.
- **Spec and tickets.** For new ports follow [the tracker guide](../../../../docs/agents/issue-tracker.md). A ticket in the port recipe is a local task file. Include the recipe step (such as T0) in its title. Use the file number for blockers.
- **Integration branch.** Cut `feature/<slug>` from `develop`. After the first merge, push it and open a **draft PR into `develop`**. Every later merge updates that PR.
- **Run notes.** Keep `IMPLEMENTER.md`, `GAPS.md`, exploration notes and `tickets/<NN>.md` handoffs under `.scratch/<slug>/notes/` in the main checkout. Leave earlier committed runs in place.

## Setup

1. Read `spec.md` and the files in `issues/`. Check dependencies and resolve the absolute feature folder once, before creating worktrees. Create `notes/tickets/` for handoffs.
2. Spawn an exploration agent that writes `notes/INDEX.md` with file and line references. Cover the type's v12 grammar, DB, renderer, specs and fixture counts.
3. Write `notes/IMPLEMENTER.md` (template below) and an empty `notes/GAPS.md`.

## Per ticket

- The coordinator [claims each eligible task](../../../../docs/agents/issue-tracker.md#claims-and-dependencies) before dispatch. Create its worktree with `git worktree add -b feature/<slug>-<NN> .claude/worktrees/<slug>-<NN> feature/<slug>`. The repo's WorktreeCreate hook can fail in agent sessions.
- Give the worker absolute paths to its task, `IMPLEMENTER.md` and worktree. Only the coordinator writes task status. Start independent tasks in parallel.
- On handoff, set the task to `review` and check the diff and acceptance criteria against the code or tests. Record gaps in `GAPS.md` under the task that owns them. Return unfinished work to the worker before merging.
- Merge one branch at a time in the integration checkout. Use `--ff-only` if the branch has the integration tip. Otherwise use a merger agent (`--no-ff`, `pnpm check` after the merge, fix only merge breakage).
- After a successful integration, mark the task `done`, push the integration branch and check which tasks are newly eligible.

## Collisions between parallel tickets

- **Shared contracts.** A ticket that owns a shared type or helper lands it first. If it cannot, the coordinator records the contract in `GAPS.md` for every consumer to follow. When a contract merges, message the agents still running.
- **Deprecate, don't delete.** A helper that live tickets depend on gets deprecated. It is removed only after every consumer has merged.
- **Decisions.** When a handoff reports a choice that contradicts DESIGN, a D-id or a v12 default, ask the maintainer before merging it. Record the answer as a D-id.

## Finish

1. Read GitHub CI on the draft PR. It covers WebKit, Argos and the full matrix, none of which run locally. Reopen the responsible task if CI exposes a failure.
2. Review the whole integration branch once more, focused on how the tickets fit together. Fix the findings with a single implementer agent.
3. Remove the worktrees after checking that each one is clean and merged.
4. Follow the [delivery and legacy ticket rules](../../../../docs/agents/issue-tracker.md#delivery). Keep the local folder until the PR merges.

## IMPLEMENTER.md template

```markdown
- Task: <absolute file path>. Spec: <absolute path to spec.md>. Docs: v13/docs/{DESIGN,REQUIREMENTS,DECISIONS}.md. Recipe: v13/docs/agents/port-diagram/.
- Notes: this folder. Read INDEX.md, GAPS.md and tickets/<NN>.md for each blocker. Write only your own handoff here.
- Worktree: <absolute worktree path> on feature/<slug>-<NN>. Stay out of other worktrees except to read the shared brief and write your handoff. Run `pnpm install` first.
1. Confirm your base with `git merge-base --is-ancestor <integration> HEAD`. If that fails, check with the coordinator before proceeding.
2. Work test-first: write a failing test, then the code that makes it pass. Test through `createMermaid().render()`, except where the recipe step names another seam.
3. Stay in the ticket's scope. Touch shared files minimally and additively. Escalate decisions instead of making them.
4. Run `pnpm check` until it is green. Don't push, open PRs, or comment on or close issues.
5. Before reporting, merge <integration> and run `pnpm check` again.
6. Write tickets/<NN>.md (≤ 40 lines): exports, how to use them, test helpers, gz size, unmet criteria.
7. Reply in ≤ 12 lines: branch, head sha, checks, deviations, unmet criteria.
```
