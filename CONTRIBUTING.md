# Contributing to Mermaid

Thank you for wanting to help. The guides are in [`packages/docs/community`](./packages/docs/community):

- [Contributing guide](./packages/docs/community/contributing.md): set-up, the rules the code must keep, the checks to run, and how to send a pull request
- [AI agent guide and skills](./packages/docs/community/contributing.md#ai-agent-guide-and-skills): [`AGENTS.md`](./AGENTS.md) and built-in skills under [`.agents/skills/`](./.agents/skills), including [`review-pr`](./.agents/skills/review-pr/SKILL.md) and [`migrate-pr-v13`](./.agents/skills/migrate-pr-v13/SKILL.md)
- [Migrating an open v12 pull request](./packages/docs/community/contributing.md#migrating-an-open-pull-request-from-v12): checking whether an older pull request still applies on v13 and porting it, with the cross-agent [`migrate-pr-v13`](./.agents/skills/migrate-pr-v13/SKILL.md) skill
- [Repository layout](./packages/docs/community/repo-layout.md): which folder is what
- [Architecture](./packages/docs/community/architecture.md): how a diagram goes from text to output
- [Testing](./packages/docs/community/testing.md): the kinds of test and when each is needed
- [Adding a diagram type](./packages/docs/community/new-diagram.md) and [writing its parser](./packages/docs/community/new-diagram-parser.md)
- [Adding a layout engine](./packages/docs/community/layout-makers-guide.md)
- [Adding a shape](./packages/docs/adding-new-shape.md)
- [Plugin maker's guide](./packages/docs/community/plugin-makers-guide.md): building a plugin in this repository or in your own

Pull requests go to the `develop` branch.
