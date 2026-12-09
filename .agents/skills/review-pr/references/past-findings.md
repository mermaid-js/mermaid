# What reviews of v13 pull requests have found

Taken from the reviews of about 25 v13 pull requests up to December 2026, in `mermaid-js/mermaid` and the archived `mermaid-js/mermaid-v13` (written `v13#<n>` below). Look in these places first. The list is ordered by how often each kind of finding came up.

## Recurring findings

1. **A decision that was never escalated, or a decision file that reads as decided while the question is open.** A deliberate v12 difference or a change to DESIGN merged before the maintainer answered. This was the only recurring serious finding. Examples: #8996 (D872), #8981 (four open questions for the maintainer, and marked ready while its body said draft), #9091 (an amendment to D374), v13#1597.
2. **A stale body or wrong facts.** "CI result: to fill in", "Argos not reviewed yet", a body that leaves out a changed file (#9090, #9082, v13#1606, v13#1598, v13#1620). Wrong D-ids after a renumbering (#8996 cites D871 in a commit; #8977 was renumbered five times). Wrong claims in migration notes and decision files: a contrast range (#9091), a parity claim (#9079), a table format against D645 (#9116).
3. **Weak tests.** Only one branch tested, an assertion such as `diagnostics.length > 0`, a test that also passes on the base, hard-coded geometry, an invariant that the change itself weakened (#9099, #9096, #8996, v13#1606, v13#1596).
4. **Core size over budget** by 50 to 100 bytes, needing a raise the maintainer approves (v13#1620, v13#1597, v13#1622).
5. **Layout and logic bugs in large features, found by running the code.** Non-members drawn inside group boxes and a 570 px box (#9078), hidden participants counted (#9102), reversed arrows and arrows at the source end (#9099).
6. **A missing divergence entry or migration fragment** for a deliberate v12 difference (#9091, `kanban.json`).
7. **Module state and copied helpers.** A `WeakMap` where `ctx.warn` (D879) exists, and copies of core helpers (#9078).
8. **Changes in the nightly tiers that nobody looked at.** The PR's Argos build covers `pr-check` and `baseline` only. #9099 changed 57 nightly fixtures and #9090 changed 52.
9. **Unbounded input and worst-case cost.** Unbounded participant width and ASCII grid (#9079), group passes quadratic in N (#9078).
10. **CI and workflow correctness.** A gate that passed when the tool itself failed (#9111), more workflow permissions than needed and a diff not taken from the merge base (#9050), a security regression in an editor script (#9086).

## What review missed

- **Slow drift in speed.** Flowchart rendering got about 9% slower over November 2026 and no single PR was flagged (#9027, #9029). Report the bench number on every PR, small ones included, and recommend `pr-perf-review` for hot paths.
- **Duplication and complexity.** Findings piled up and were cleared in bulk (#9020 with 154 findings, #9077, #9089, #9096). The structural audit on PRs (D896, #9111) now covers this; read its comment.
- **A byte count that was rounded.** The bench comment rounded bytes, so an overrun of 4 B read as passing (#9047). Compare exact bytes.
- **Stale facts in a decision file** after a later PR changed the code (#9036 after #9034).
- **A bug that was already there.** A review of #8977 found the `DIRECTIVE_UNSAFE_KEY` bug in surrounding code; it was fixed in #9093. List such finds under "Pre-existing".
- **No review at all.** Several PRs merged unreviewed, one with 538 changed files (#9105). Size is not a reason to skim: split the diff as step 5 says.

## What the first live run showed

- **A new parser of outside input was not on the security list.** #9120 added a binary font reader behind a CLI command. The security checklist did not apply by its own wording, and the hostile-file checks were done only because the reviewer thought of them. They found a 10 KB file that ran for five minutes, a 391 KB file that used 2.8 GB, and malformed-file errors that escaped the tool's own error type. The checklist now covers code that reads outside input.

## What found nothing

- A security section on every review. It found nothing in any sampled PR, so the security checklist now applies only when the diff touches the areas it names.

## Why the maintainer has closed PRs unmerged

- Cost against payoff: about 1,000 lines for a small visual gain (v13#1583), complexity and core bytes (v13#1570, v13#1571), a move of 374 fixtures (v13#1190).

When a PR is large for what it gains, say so as a 💡 with the numbers. The decision is the maintainer's.
