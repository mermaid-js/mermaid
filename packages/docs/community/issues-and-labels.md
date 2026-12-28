---
description: 'Where to post in the Mermaid repository, what happens to your issue, what our labels mean, and how to find something to work on.'
---

# Issues, labels and discussions

This page is about what happens after you hit "New issue": where things go, what our labels mean, and how to find something to work on. We keep the labels in one file, [`.github/labels.yml`](https://github.com/mermaid-js/mermaid/blob/develop/.github/labels.yml), and the tables below are generated from it, so they're always up to date.

## Where to post

| You want to | Go here |
| --- | --- |
| Report a bug | [Bug report](https://github.com/mermaid-js/mermaid/issues/new?template=bug_report.yml) |
| Ask for a feature | [Feature request](https://github.com/mermaid-js/mermaid/issues/new?template=feature_request.yml) |
| Propose a new diagram type | [Diagram proposal](https://github.com/mermaid-js/mermaid/issues/new?template=diagram_proposal.yml) |
| Propose new syntax for a diagram | [Syntax proposal](https://github.com/mermaid-js/mermaid/issues/new?template=syntax_proposal.yml) |
| Propose a theme | [Theme proposal](https://github.com/mermaid-js/mermaid/issues/new?template=theme_proposal.yml) |
| Point out a problem in the docs | [Documentation](https://github.com/mermaid-js/mermaid/issues/new?template=documentation.yml) |
| Ask how to do something | [Question](https://github.com/mermaid-js/mermaid/issues/new?template=question.yml) |
| Report a vulnerability | [Security](./security.md). Please don't open a public issue for it. |

Questions are issues too. Anyone can answer one, a maintainer or someone else from the community, and we close it once it's answered. The next person with the same question can find it by searching issues of type Question.

## What happens to your issue

1. The form sets the issue type (Bug, Feature, Task or Question) and adds `needs: triage`.
2. Our triage bot reads the issue. It checks the type and adds labels for the diagram types, plugins and areas involved. Then it removes `needs: triage`.
3. If it's really a question, whatever form it came through, the bot sets the type to Question. The issue stays open so that anyone can answer it.
4. If we need more from you, like a diagram that shows the problem, the issue gets `needs: info` and a comment saying what's missing. Your reply removes the label. If we don't hear back in 30 days, the issue is closed. Reply after that and it reopens.
5. If a maintainer needs to make a call, for example whether a feature fits Mermaid, the issue gets `needs: decision`. The decision ends up in a comment that starts with `Decision:`.

We're still setting the triage bot up. Until it runs, one of us does steps 2 and 3 by hand, so it can take a little longer. The rest of the label automation is also switched off for now: until we finish moving to these labels, your reply won't remove `needs: info` or reopen a closed issue, and pull requests don't get path labels yet.

Once it runs, the bot takes another look when you edit the description, and a maintainer can ask for a new pass by commenting `/retriage`. The bot is allowed to change labels a person added. Honestly, it's better at this than we are.

When we close an issue, we use GitHub's close reasons: **completed** when it's fixed, **not planned** when Mermaid won't do it, and **duplicate** when another issue already covers it, with a link to that one.

## Issue types

Every issue has one of GitHub's built-in issue types.

| Type | For |
| --- | --- |
| Bug | Something doesn't work as documented, slow rendering included |
| Feature | New behaviour, new syntax, a new shape or a new diagram type |
| Task | Documentation and anything else |

## Labels

Labels say what an issue or pull request is about. They don't say how far the work has come. That's what assignees, linked pull requests and comments are for.

We learned this the hard way. When we checked our old labels against 1,379 issues, labels like "Approved" and "Reproduced" were wrong four times out of ten, and "Good first issue" almost nine times out of ten. Nobody took them off when they stopped being true. So we kept the labels that describe facts and dropped the rest. Less is more.

### What it's about

An issue or pull request can have up to four labels from each of these families. If more apply, it gets the family's `several` label instead.

<!-- Generated from .github/labels.yml by `pnpm gen:labels`. Do not edit by hand. -->

**Diagram types:** one label per diagram type: `diagram: agentflow`, `diagram: architecture`, `diagram: block`, `diagram: c4`, `diagram: class`, `diagram: cynefin`, `diagram: er`, `diagram: eventmodeling`, `diagram: flowchart`, `diagram: gantt`, `diagram: gitgraph`, `diagram: info`, `diagram: ishikawa`, `diagram: journey`, `diagram: json`, `diagram: kanban`, `diagram: mindmap`, `diagram: orgchart`, `diagram: packet`, `diagram: pie`, `diagram: quadrant`, `diagram: radar`, `diagram: railroad`, `diagram: requirement`, `diagram: sankey`, `diagram: sequence`, `diagram: state`, `diagram: swimlane`, `diagram: timeline`, `diagram: treemap`, `diagram: treeview`, `diagram: usecase`, `diagram: venn`, `diagram: wardley`, `diagram: xychart` and `diagram: zenuml`. We also have:

| Label | Means |
| --- | --- |
| `diagram: new` | A proposal for a new diagram type |
| `diagram: several` | Five or more diagram types, or code that all of them share |

**Plugins:** one label per optional package: `plugin: autoload`, `plugin: hand-drawn`, `plugin: html-labels`, `plugin: icons`, `plugin: interactions`, `plugin: layout-elk`, `plugin: layout-grid`, `plugin: layout-tala`, `plugin: layout-tidy-tree` and `plugin: math`. We also have:

| Label | Means |
| --- | --- |
| `plugin: several` | Five or more plugins or layouts |

**Areas:**

| Label | Means |
| --- | --- |
| `area: parser` | Syntax, lexing and parsing, and the language facet |
| `area: layout` | Positioning, spacing and edge routing in the core layouts |
| `area: rendering` | SVG output, text measurement, fonts, shapes and markers |
| `area: theming` | Themes, theme variables, looks and CSS |
| `area: config` | Configuration, directives and front matter |
| `area: api` | The JS API, the DOM adapter, and Mermaid inside other tools |
| `area: docs` | Documentation |
| `area: build` | Bundles, packaging, CI and developer tooling |
| `area: security` | Sanitising, secure configuration, ReDoS and the like |
| `area: accessibility` | Accessible output and docs |
| `area: performance` | Speed and size |
| `area: several` | Five or more areas |

<!-- End of generated section. -->

### Waiting for someone

| Label | Waiting for | Goes away when |
| --- | --- | --- |
| `needs: triage` | The triage bot | The bot has labelled the issue |
| `needs: info` | You, the person who opened the issue | You comment |
| `needs: decision` | A maintainer | A maintainer comments `Decision: …`, or the issue is closed. On a pull request, a maintainer removes it |

### Pull requests

Pull requests get their diagram, plugin and area labels automatically, from the files they change. You don't need to add any labels yourself.

Labels that start with `ci:` are read or set by CI jobs. For example, `ci: visual full` photographs every visual test instead of only the ones your change touches. Maintainers add these when they're needed.

## Finding something to work on

We don't have a "good first issue" label anymore. It went stale too fast to be useful. Instead, pick a diagram type you know and look for open bugs that nobody has taken and that aren't waiting on anything:

```
is:issue is:open type:Bug label:"diagram: flowchart" no:assignee -label:"needs: decision" -label:"needs: info"
```

Say in the issue that you're on it before you start, so two people don't end up doing the same work. The [contributing guide](./contributing.md) has the rest.

## Discussions

Discussions are for ideas, for showing what you've made and for open-ended talk. New questions go in an [issue](https://github.com/mermaid-js/mermaid/issues/new?template=question.yml); the Q&A categories keep the questions already asked there.

| Category | For |
| --- | --- |
| Writing diagrams | Syntax, and whether Mermaid can draw something |
| Layout and spacing | Where things end up, spacing and edge routing |
| Styling and themes | Themes, colours, classes and CSS |
| Using Mermaid in your site or tool | Markdown hosts, wikis, docs sites, frameworks and the Live Editor |
| API, configuration and export | The JavaScript API, configuration, the CLI and exporting images |
| Upgrading and releases | Versions, and moving from v12 to v13 |
| Ideas | Ideas that aren't ready to be an issue yet |
| Show and tell | Things you've made with Mermaid |
| Polls | Polls from us |
| Announcements | Releases and news |
