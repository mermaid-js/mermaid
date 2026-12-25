# Triage Labels

<!-- Generated from .github/labels.yml by `pnpm gen:labels` (D954). Do not edit by hand. -->

The labels of `mermaid-js/mermaid`, for issues and pull requests, v12 and v13 alike. [`.github/labels.yml`](../../.github/labels.yml) defines them and [Issues, labels and discussions](../../packages/docs/community/issues-and-labels.md) explains them to contributors. To change a label, edit the labels file and run `pnpm gen:labels`; never create one on GitHub by hand.

## Rules

- A label says what an issue or pull request is about. It never holds a state that can change while nobody touches it: approved, reproduced, in progress and "good first issue" go in a comment, an assignee or a linked PR, not a label.
- Bug, Feature, Task and Question are GitHub issue types, not labels. Closed issues carry a close reason (completed, not planned, duplicate) instead of a label.
- The triage agent owns the diagram, plugin and area labels on issues and may change or remove labels a person set. On pull requests the path labeler sets them from the files a PR changes.
- Labels per family: at most `diagram:` 4, `plugin:` 4, `area:` 4. One more and the family's `several` label replaces them (the `Label limit` workflow does this).
- A diagram keyword that is only an alias, such as `c4beta`, `flowchart-elk` or `stateDiagram-v2`, gets its package's label (`diagram: c4`). Only the keywords in the labels file, such as `swimlane`, get labels of their own.
- `needs: triage` means only that the triage agent has not finished with the issue. Only the agent removes it.
- A question stays an issue: the agent sets the issue type Question and labels it like any other issue. Anyone may answer it, and it is closed as completed once answered. It is not moved to GitHub Discussions (D957).

## Roles

Use these for public issues in `mermaid-js/mermaid`. Local tasks use the [file status and blocker rules](issue-tracker.md#claims-and-dependencies).

| Label in mattpocock/skills | Label in our tracker | Meaning |
| --- | --- | --- |
| `needs-triage` | `needs: triage` | The triage agent has not finished with this issue |
| `needs-info` | `needs: info` | Waiting on the reporter for more information |
| `ready-for-agent` | No label: assign the agent, or say so in a comment | Fully specified, ready for an AFK agent |
| `ready-for-human` | No label: assign a person, or say so in a comment | Requires human implementation |
| `wontfix` | No label: close the issue as not planned | Will not be actioned |

Specs and tasks created by `/to-spec` and `/to-tickets` live in `.scratch/`, skip triage and carry no GitHub labels. Leave the public issue's labels alone when assigning or completing a local task.

## Diagram types

| Label | Means | Owner |
| --- | --- | --- |
| `diagram: agentflow` | The agentflow diagram type | triage agent, PR path labeler |
| `diagram: architecture` | The architecture diagram type | triage agent, PR path labeler |
| `diagram: block` | The block diagram type | triage agent, PR path labeler |
| `diagram: c4` | The c4 diagram type | triage agent, PR path labeler |
| `diagram: class` | The class diagram type | triage agent, PR path labeler |
| `diagram: cynefin` | The cynefin diagram type | triage agent, PR path labeler |
| `diagram: er` | The er diagram type | triage agent, PR path labeler |
| `diagram: eventmodeling` | The eventmodeling diagram type | triage agent, PR path labeler |
| `diagram: flowchart` | The flowchart diagram type | triage agent, PR path labeler |
| `diagram: gantt` | The gantt diagram type | triage agent, PR path labeler |
| `diagram: gitgraph` | The gitgraph diagram type | triage agent, PR path labeler |
| `diagram: info` | The info diagram type | triage agent, PR path labeler |
| `diagram: ishikawa` | The ishikawa diagram type | triage agent, PR path labeler |
| `diagram: journey` | The journey diagram type | triage agent, PR path labeler |
| `diagram: json` | The json diagram type | triage agent, PR path labeler |
| `diagram: kanban` | The kanban diagram type | triage agent, PR path labeler |
| `diagram: mindmap` | The mindmap diagram type | triage agent, PR path labeler |
| `diagram: orgchart` | The orgchart diagram type | triage agent, PR path labeler |
| `diagram: packet` | The packet diagram type | triage agent, PR path labeler |
| `diagram: pie` | The pie diagram type | triage agent, PR path labeler |
| `diagram: quadrant` | The quadrant diagram type | triage agent, PR path labeler |
| `diagram: radar` | The radar diagram type | triage agent, PR path labeler |
| `diagram: railroad` | The railroad diagram type | triage agent, PR path labeler |
| `diagram: requirement` | The requirement diagram type | triage agent, PR path labeler |
| `diagram: sankey` | The sankey diagram type | triage agent, PR path labeler |
| `diagram: sequence` | The sequence diagram type | triage agent, PR path labeler |
| `diagram: state` | The state diagram type | triage agent, PR path labeler |
| `diagram: timeline` | The timeline diagram type | triage agent, PR path labeler |
| `diagram: treemap` | The treemap diagram type | triage agent, PR path labeler |
| `diagram: treeview` | The treeview diagram type | triage agent, PR path labeler |
| `diagram: usecase` | The usecase diagram type | triage agent, PR path labeler |
| `diagram: venn` | The venn diagram type | triage agent, PR path labeler |
| `diagram: wardley` | The wardley diagram type | triage agent, PR path labeler |
| `diagram: xychart` | The xychart diagram type | triage agent, PR path labeler |
| `diagram: zenuml` | The zenuml diagram type | triage agent, PR path labeler |
| `diagram: swimlane` | The swimlane diagram, served by diagram-flowchart | triage agent, PR path labeler |
| `diagram: new` | A proposal for a new diagram type | triage agent, PR path labeler |
| `diagram: several` | Five or more diagram types, or code that all of them share | triage agent, PR path labeler |

## Plugins and layouts

| Label | Means | Owner |
| --- | --- | --- |
| `plugin: layout-elk` | The layout-elk package | triage agent, PR path labeler |
| `plugin: layout-grid` | The layout-grid package | triage agent, PR path labeler |
| `plugin: layout-tala` | The layout-tala package | triage agent, PR path labeler |
| `plugin: layout-tidy-tree` | The layout-tidy-tree package | triage agent, PR path labeler |
| `plugin: autoload` | The autoload package | triage agent, PR path labeler |
| `plugin: hand-drawn` | The hand-drawn package | triage agent, PR path labeler |
| `plugin: html-labels` | The html-labels package | triage agent, PR path labeler |
| `plugin: icons` | The icons package | triage agent, PR path labeler |
| `plugin: interactions` | The interactions package | triage agent, PR path labeler |
| `plugin: math` | The math package | triage agent, PR path labeler |
| `plugin: several` | Five or more plugins or layouts | triage agent, PR path labeler |

## Areas

| Label | Means | Owner |
| --- | --- | --- |
| `area: parser` | Syntax, lexing and parsing, and the language facet | triage agent, PR path labeler |
| `area: layout` | Positioning, spacing and edge routing in the core layouts | triage agent, PR path labeler |
| `area: rendering` | SVG output, text measurement, fonts, shapes and markers | triage agent, PR path labeler |
| `area: theming` | Themes, theme variables, looks and CSS | triage agent, PR path labeler |
| `area: config` | Configuration, directives and front matter | triage agent, PR path labeler |
| `area: api` | The JS API, the DOM adapter, and Mermaid inside other tools | triage agent, PR path labeler |
| `area: docs` | Documentation | triage agent, PR path labeler |
| `area: build` | Bundles, packaging, CI and developer tooling | triage agent, PR path labeler |
| `area: security` | Sanitising, secure configuration, ReDoS and the like | triage agent, PR path labeler |
| `area: accessibility` | Accessible output and docs | triage agent, PR path labeler |
| `area: performance` | Speed and size | triage agent, PR path labeler |
| `area: several` | Five or more areas | triage agent, PR path labeler |

## Needs: queues with an owner that clears them

| Label | Means | Owner |
| --- | --- | --- |
| `needs: triage` | The triage agent hasn't finished with this issue. Issues only | triage agent |
| `needs: info` | Waiting for the reporter, whose comment removes it. Issues only | labels-needs.yml |
| `needs: decision` | A maintainer owes a decision. Removed by Decision comment, close or hand | labels-needs.yml |

## vetting

| Label | Means | Owner |
| --- | --- | --- |
| `vetting: needs human` | A maintainer looks before an agent reads this. Not a verdict | review-pr.yml, maintainers |
| `vetting: blocked` | Looks like an attack on agents. No agent acts on it | review-pr.yml, maintainers |

## CI: labels a workflow reads or writes

| Label | Means | Owner |
| --- | --- | --- |
| `ci: visual full` | Photographs every visual fixture on this PR. PRs only | ci.yml, visual job |
| `ci: nightly-fallow` | The issue for a failed nightly fallow run | fallow-nightly.yml |
| `ci: fuzz` | The issue for a failed nightly fuzz run | fuzz-nightly.yml |

## Kept as they are

Outside the families, and left exactly as they are:

- `Sponsored by MermaidChart`
- `Closed by triage bot`
- `run pr tests`
- `run release test`
- `CI: full argos`
- `dependencies`
- `github_actions`
