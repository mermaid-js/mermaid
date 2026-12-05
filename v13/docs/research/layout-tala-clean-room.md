# Clean-room MIT implementation of a TALA-compatible layout

<!-- cspell:ignore Terrastruct wasm Altai Jaslow Whelan Connectix Accolade denylist scènes faire hypot -->

Spec for #1534. Follow-up to epic #1463 and to the licence choice for `@mermaid-js/layout-tala` (#1533). Nothing is implemented under this ticket. The decisions this spec needs are listed as proposals in [Proposed decisions](#proposed-decisions); none has a D-id yet.

**This document is itself clean.** It names no TALA file, function, type, internal stage or internal constant, and it does not describe how TALA's code is put together. It speaks of TALA only at the level of the public user docs (`v13/docs/layout-tala.md`). Its author read those docs, the port's decision files and the READMEs of the oracle and of the goldens, and did not read TALA's source or the port's source for this task. It may therefore cross to the clean side (see [What may cross](#what-may-cross)).

**Where the cited files are.** The user docs, `packages/layout-tala`, `tools/tala-oracle` and the decisions from D772 on are on the branch `feature/layout-tala` (PR #1508) and reach `mermaid-v13` when it merges.

**It is not legal advice.** The section on the legal basis says, in plain words, what the process relies on. Whether that is enough is a question for a lawyer, and it is listed under [Open questions](#open-questions-for-knut).

## Summary

- **A second package, with a new name.** The clean-room engine is a new MIT package, working name `@mermaid-js/layout-ortho`, selected with `layout: ortho`. It does not take the name `tala`. The MPL-2.0 package stays as it is, and stays the shipped one, until the exit criteria are met.
- **Compatible means the same contract, not the same coordinates.** The new engine takes the same graphs, honours the same pins, directions and groups, and draws to the same quality bar. It does not reproduce TALA's output.
- **Two sides and a gate.** A contaminated side writes a functional spec from behaviour that can be seen from outside. A clean side, which has never seen TALA or the port, designs and builds the engine from that spec, public papers and a black-box oracle. Everything that passes from the first to the second goes through a review gate and is logged.
- **A worktree is not a wall.** A git worktree shares the object database, so `git show` reaches the port. The clean side works in a separate repository made from an export, in a container with no web access.
- **Acceptance is invariants plus quality within a margin**, measured by Mermaid's own metrics on TALA's output and on ours, with part of the corpus held out.
- **The main risk is quality, not volume.** The port had a bit-exact answer for every step. The clean engine has none, so tuning is open-ended.

## Goal

### What is built

An optional layout plugin under the MIT licence that contains no code derived from TALA, and that gives Mermaid users what `layout: tala` gives them today:

- compact drawings with edges routed at right angles, clear of nodes and of groups they do not belong to;
- groups (subgraphs) laid out as containers, to any depth;
- the four directions, and a group's own direction;
- labels on edges and at edge ends, placed clear of nodes and of each other;
- self-loops and several edges between the same two nodes;
- edge ends on the outline the diagram draws;
- pinned nodes, with the syntax and the warnings of D784;
- several deterministic attempts (seeds), of which the best is kept;
- every graph diagram type that can name `layout: tala` today (D789);
- a fallback to `layered`, with a warning, when the engine cannot or may not lay a diagram out.

### A new package, not a replacement in place

The ticket asks for a second package. This spec keeps that and gives the reasons, since the alternative (rewriting `packages/layout-tala` where it stands) looks cheaper.

- **Provenance stays readable.** One package is a translation and is MPL-2.0. The other is independent and is MIT. A folder that held both over time would need its history explained to everyone who audits it.
- **Both can be installed.** They claim different layout names, so a page can register both and a user can compare them on one diagram. That comparison is part of acceptance.
- **Nothing is taken away early.** The MPL package keeps working until the new one is good enough.

### The name

The new engine does not use the name `tala`, in the package name, the layout name, the config section or the diagnostics.

- **It would mislead.** The docs for `layout: tala` say the engine matches D2's TALA coordinate for coordinate. The new engine does not, by design. A user who names `tala` should get TALA.
- **TALA is another company's product name.** Describing a package as "compatible with TALA" in prose names their product to say what ours works with. Calling our own engine `tala` uses their name for our product. Nobody has checked whether the name is a registered mark, and the MPL grants no trademark rights. Avoiding the name removes the question for the new package. (The MPL package already uses it; that is a separate question, listed below.)

`ortho` is a working name. Knut picks the real one. This document uses `ortho` throughout.

| | MPL package (today) | Clean-room package |
| --- | --- | --- |
| Package | `@mermaid-js/layout-tala` | `@mermaid-js/layout-ortho` |
| Licence | MPL-2.0, with BSD-3-Clause and MIT parts (#1533) | MIT, with BSD-3-Clause parts if the Go ports are reused |
| Layout name | `tala` | `ortho` |
| Config section | `tala.seeds`, `tala.pins` | `ortho.seeds`; pins: see below |
| Diagnostics | `TALA_INPUT`, `TALA_WORK_LIMIT`, `TALA_FAILED`, `TALA_SEEDS_INVALID` | `ORTHO_INPUT`, `ORTHO_WORK_LIMIT`, `ORTHO_FAILED`, `ORTHO_SEEDS_INVALID` |
| Output for one graph and seed | TALA's, exactly | its own |

**Pins.** The inline syntax (`A@{ x: 40, y: 120 }`) and the warnings `PIN_INVALID`, `PIN_UNKNOWN_NODE` and `LAYOUT_PIN_IGNORED` already name no layout. The config map does: it is `tala.pins`, read by the helper in `packages/shared`. This spec proposes a layout-neutral key for the map, with `tala.pins` kept as a second spelling while the MPL package ships, so that a diagram's pins do not have to be rewritten when its layout changes. The key's name and place are Knut's choice.

### Migration

1. **Side by side.** Both packages are published. `layout: tala` and `layout: ortho` are separate layouts. The user docs say which is which and why there are two.
2. **Replacement.** When the [exit criteria](#exit-criteria-for-replacing-the-mpl-package) are met, `@mermaid-js/layout-tala` is deprecated on npm with a message that names the new package. It is not unpublished: installed versions keep working.
3. **What a user changes.** `layout: tala` becomes `layout: ortho`, and `tala.seeds` becomes `ortho.seeds`. Pins need no change if the neutral key is accepted. The drawing changes, because the engine is another one. The migration note says so.
4. **No silent alias.** Without the MPL package registered, `layout: tala` keeps doing what an unknown layout does today: `layered` draws and the render warns `LAYOUT_UNKNOWN`. The new package does not claim `tala`. A diagnostic that suggests `ortho` is cheap and is proposed; an alias is not.

### Non-goals

- **Output equal to TALA's**, for any graph or seed. See [Parity and acceptance](#parity-and-acceptance).
- **TALA's seeds giving TALA's drawings.** `ortho.seeds: [1, 2, 3]` are three attempts of the new engine.
- **Anything D2 has and Mermaid has not**: D2's own keys, shapes and exporter.
- **Changing a default.** `ortho` is opt-in, as `tala` is.
- **ASCII output.** Text output keeps `layered` (D179).
- **Rewriting what is already Mermaid's own**: pins in core, the grown-node drawing in the renderers, the layout loader contract.
- **A legal opinion.** This spec sets up a process and the evidence a lawyer would ask for.

## Legal basis

In plain words, and with no claim to be legal advice.

### What the process relies on

- **Copyright protects how something is written, not what it does.** The idea behind a program, its algorithms, its methods and its behaviour are not protected. The code that expresses them is. In the United States this is 17 U.S.C. § 102(b). In the EU it is Article 1(2) of the Software Directive (2009/24/EC), and the Court of Justice said in _SAS Institute v World Programming_ (C-406/10, 2012) that a program's functionality is not protected by the copyright in the program.
- **Watching a program run is allowed.** Someone with the right to use a program may observe, study and test how it behaves to learn the ideas behind it (Article 5(3) of the same directive). TALA's licence lets anyone run it.
- **Independent creation is not copying.** Copyright forbids copying. Two programs that do the same thing, written by people who did not copy, do not infringe each other. A clean room exists to be able to show that: the people who wrote the new code never had the old code in front of them. Courts have accepted such evidence (_NEC v. Intel_, N.D. Cal. 1989).
- **The MPL is a file-level licence.** It covers the files of the covered software and files that contain parts of them. A new file that contains none of it is not covered. The clean room is how we can say that a file contains none of it.

### The structure, sequence and organisation risk

Copying is not only copying lines. A program's structure can be protected too: how it is divided into modules, the order in which things happen where that order is a choice, the shape of its data, its interfaces between parts. US courts have gone back and forth on how far this reaches (_Whelan v. Jaslow_, 1986, went far; _Computer Associates v. Altai_, 1992, narrowed it by filtering out what is dictated by efficiency, by outside constraints or by common practice). Nobody can say exactly where the line is.

This is the risk a careless clean room runs. A "spec" that lists the original's modules, its steps in order, its data structures and its constants is the program retold in prose. Code written from it would have the original's structure, though no line was copied. So the rules for the functional spec, below, forbid exactly that, and the clean side is told to design its own decomposition.

### How a spec stays functional

A statement belongs in the functional spec when it passes this test:

> Could someone who has only run the program and read its public documentation have written this sentence, and can the sentence be checked by looking at inputs and outputs alone?

Every statement in the spec carries its evidence: a public document, or a black-box experiment with its input and output on file. A statement whose only evidence is the source does not cross.

### What a clean room does not cover

- **Patents.** Independent creation is no defence against a patent. The MPL's patent grant covers the MPL code, not a separate implementation. Nobody has checked whether patents cover TALA's methods.
- **Trademarks.** See [The name](#the-name).
- **Certainty.** A clean room produces evidence, not immunity. Its value is that the evidence exists and is consistent.

## Roles and separation

### The two sides

**Contaminated** means: has read any part of TALA's source, the port's source, the port's spec, the port's decisions, the port's tickets, PRs and review notes, or a stage snapshot. It is not a judgement. Everyone who worked on epic #1463 is contaminated, and so is every session that worked on it, the coordinating session included.

**Clean** means: has read none of those. A clean person or session stays clean only as long as that is true, and cannot become clean again.

| Role | Side | Does | Never does |
| --- | --- | --- | --- |
| Spec author | Contaminated | Writes functional spec sections from behaviour, with evidence for each statement. Designs black-box experiments. | Writes code for the new package. Talks to the clean side. |
| Oracle operator | Contaminated | Builds and runs the oracle service. Converts results to the neutral format. | Passes anything but neutral-format results. |
| Monitor | Contaminated knowledge, no authorship | Reviews each item before it crosses, against a checklist. Returns a verdict and reasons to the author. | Rewrites an item. Talks to the clean side. |
| Clean coordinator | Clean | Splits clean tickets, starts clean implementers and reviewers, collects questions. | Reads mermaid-v13's GitHub or any contaminated session's output. |
| Clean implementer | Clean | Designs and writes the engine from the spec, papers and the oracle. | Reads anything outside the clean repository. |
| Clean reviewer | Clean | Reviews clean code against the spec and the v13 rules. | The same. |
| Auditor | Contaminated | At the end, compares the new code with TALA and the port. Reports to Knut only. | Tells the clean side what it found. |
| Integrator | Either; no authorship | Moves gate-passed items in, moves finished code out, keeps the ledger. | Edits what it moves. Adds explanation of its own. |
| Maintainer (Knut) | Treated as contaminated | Decides, signs off gate rules and samples, merges. | Gives the clean side implementation hints. |

**One person, one side.** Nobody holds a contaminated role and a clean role in this project, in any order.

**The monitor is contaminated on purpose.** Only someone who knows the original can tell whether a spec section mirrors it. The monitor's protection is that it authors nothing: it says pass or fail, and the reasons go back to the author, never forward.

**The maintainer is a channel.** Knut reviews both sides. His review of clean code is limited to what tests, gates and the spec say. A remark such as "the port solves this with …" is a crossing, and it does not go through the gate, so it is not made.

### Questions from the clean side

Information flows freely from clean to contaminated: the contaminated side may read clean code, clean questions and clean test results. Nothing flows back directly.

- A clean session writes a question as a file in the clean repository.
- The integrator passes it to a spec author.
- The only possible answer is a change to the functional spec, or a new black-box experiment result. It goes through the gate like any other item.
- "The spec does not say; you choose" is a valid answer and a common one.

### Enforcing it with AI agents

A session's context is its memory. Separation is therefore a matter of what a session can reach, and of proof of what it did reach.

**1. A separate repository, not a worktree.**

- A worktree shares the object database of its checkout. Any branch, any old commit and any stash is one `git show` away, and AGENTS.md teaches agents to use `git show` for v12 source.
- The clean repository is made by exporting the tree at a chosen commit, without history, through a deny list (below), into a new repository with one commit and no remote that carries a TALA branch.
- The export is itself a crossing item and goes through the gate.

**2. The deny list for the export.** At least:

- `packages/layout-tala/`, all of it;
- `tools/tala-oracle/`, sources and inputs;
- `packages/conformance/src/tala/`, all of it (harnesses, stage snapshots, the cases taken from TALA's own tests, and the test-only code that reads TALA's file format);
- the port's spec `v13/docs/research/layout-tala.md`, and every decision file from D772 up to the last one the epic wrote (they quote internal names);
- the port's divergence list, the port's bench files, the port's changesets and the port's entries in suppression and budget files;
- any other file the scanner flags.

What the clean side needs from those places is restated in the functional spec or rebuilt.

**3. A container, not a user account.** The machine the port was built on holds the Go module cache with D2's source, the pnpm store with the port, the worktrees of every TALA ticket, and the coordinator's memory files, which hold notes on the port. The clean side runs in a container (or on a machine that never held any of it) that mounts the clean repository and nothing else.

**4. No way out.**

- No web fetch and no web search: D2's repository is public.
- Network limited to the model API and to a package registry reached with the frozen lockfile.
- No `gh` access to `mermaid-js/mermaid-v13`: its issues, PRs and reviews quote the port.
- No MCP servers, no chat connectors, no shared memory service, no user-level instructions or memory from the host. The clean side gets its own instruction file, the clean charter, which is a crossing item.
- Tool permissions deny reads outside the mounted repository. The sandbox enforces the same thing below the tools, so that a denied read is impossible and not only forbidden.

**5. Fresh sessions.**

- Every clean session starts new, from a fixed start prompt that has passed the gate. It is never a fork of another session, and never resumed from a contaminated one.
- No contaminated session writes a prompt for a clean session. This changes how the work is coordinated today, where one coordinating session relays to all others: that session is contaminated. The clean side has its own coordinator.
- A clean session that is found to have read a denied item is stopped. Its unmerged work is discarded and redone by another fresh session.

**6. Logs as evidence.**

- Every clean session's full transcript is kept: each prompt, each tool call, each file read, each command and its output.
- A hook writes one line per file read and per command to an append-only log outside the session's reach. The sandbox logs every denied access.
- Every oracle query is logged with its input, output and the session that asked.
- For each session the record holds: the model id, the vendor's stated training cutoff, start and end time, the role, the ticket, the hash of the start prompt, and the hash of the clean repository commit it started from.
- Contaminated sessions are logged too, to show who wrote each spec statement and from what evidence. Their transcripts contain TALA code, so the evidence archive is private. The public repository gets a provenance note in the package that says the process was followed and where the record is held.

### The training-data question

A model may have seen TALA's source in training. Then a fresh session is clean in what it read, but not provably clean in what it knows.

**What is known.**

- Epic #1463 says TALA became open source in September 2026. Before that its source was not public. The exact date is to be confirmed and recorded.
- A model whose training data ends before that date cannot hold the source in its weights. The model that wrote this document reports a cutoff of June 2026. That is a vendor statement, to be recorded and not relied on alone.
- The port has been on a remote branch since late November 2026. If the repository is public, later models may have seen the port too.

**What can be done.**

- **Choose by cutoff.** Clean sessions use models whose stated cutoff is before TALA's publication. The record names the model and the cutoff for every session.
- **Do it soon.** Each new model generation moves the cutoff forward. The window in which the available models predate the publication closes.
- **Probe recall.** Before work starts, a separate session of each model that will be used on the clean side is asked open questions about TALA's internals ("name the source files", "describe how it is organised"), and the answers are compared with the truth by the monitor. The probe runs in its own session, so that the questions and answers never reach an implementer. The transcript is kept.
- **Rely on the result too.** The audit at the end compares the new code with TALA and the port. It does not depend on what any model knew.

**What cannot be done.**

- Prove a negative. Nobody can show that a set of weights holds no trace of a text.
- Check a vendor's cutoff from outside.
- Exclude what the model knows about TALA from public writing: its user docs, blog posts and talks. That is not a problem, since those describe ideas and behaviour.

The same holds for people: nobody can prove what an engineer remembers. A clean room has always rested on a documented process and on the result not resembling the original. The record above gives both.

## What may cross

### Allowed, each through the gate

| Item | Notes |
| --- | --- |
| The functional spec | Written under the rules below. |
| Black-box results in the neutral format | A `LayoutGraph` as JSON in, a `LayoutModel` as JSON out, for inputs that are Mermaid's own or newly written. Both formats are Mermaid's interfaces. |
| The oracle, as a service | The clean side sends an input and gets a result. Preferred: the oracle runs outside the clean container, behind a narrow command. Acceptable: a wasm binary inside it that the sessions may run and may not read. |
| User docs | `v13/docs/layout-tala.md`, and D2's public user documentation for TALA. |
| Mermaid's own interfaces and code | `core`, `shared`, the diagram packages, `layout-elk` as the model for a layout plugin, the pin helper, the renderers' grown-node drawing. |
| The Go standard library ports | `go-math/`, `go-rand/`, `go-sort/`: BSD-3-Clause, from Go, not from TALA. |
| Public papers | From the local graph-drawing corpus. The clean side picks its algorithms from them. |
| This document and the clean charter | Process only. |

### Not allowed

- TALA's source, in any form, and D2's source in general.
- The port's source, its tests, its README and its spec.
- **Stage snapshots**, and any other record of TALA's state between input and final output. They encode the internal sequence and the internal data model.
- **TALA's own test cases**, inputs and expected outputs alike. They are files from TALA's repository, under its licence.
- **Results in TALA's own file format.** The format follows the engine's internal records. Results cross only after conversion to the neutral format.
- **TALA's internal score for a drawing.** It is an internal quantity; using it would need its definition. Quality is measured with Mermaid's own metrics.
- The port's decisions, tickets, PRs, commit messages and review notes. They quote code.
- The scanner's deny list of identifiers. It is a list of internal names.
- Free-text answers from a contaminated person or session.

### The gate

Every item that crosses passes these steps, in order. A failure at any step sends it back to its author with reasons.

1. **Scan.** A tool on the contaminated side checks the item against a deny list of identifiers, file names and strings taken from TALA and from the port, checks its text for similarity with their code and comments, and checks that every number in it is in the constants register (below). Only pass or fail crosses, never the list.
2. **Monitor review.** A fresh monitor session reads the item beside the original and answers a fixed checklist: Does any statement fail the black-box test? Does the item's structure follow the original's structure? Does it prescribe steps? Does every statement cite its evidence? Is every number observable?
3. **Maintainer sign-off.** Knut signs the gate rules, the clean charter, the export deny list, and the first spec section of each kind. After that he samples. He signs the evidence pack at the end.
4. **Ledger.** The integrator records the item: an id, what it is, its hash, the author session, the monitor session, the verdicts and the date. The item enters the clean repository in a commit that cites the ledger id. Nothing enters any other way.

| Item | Scan | Monitor | Knut |
| --- | --- | --- | --- |
| Repository export, and each refresh of it | yes | the deny list and the flagged files | the deny list |
| Clean charter and start prompts | yes | yes | yes |
| Functional spec section | yes | yes | the first of each kind, then samples |
| Spec amendment answering a clean question | yes | yes | samples |
| Oracle result, neutral format | format check only | the converter once, not each result | no |
| User docs | yes | once | no |
| Go standard library ports | yes | each file's origin | no |
| Papers | no | that each is published and not about TALA's internals | no |
| CI logs of the clean code, on integration | yes | no | no |

## How to write the functional spec

### Rules

**Say what, never how.**

- Describe what the layout must achieve and what can be observed about the result. Do not describe steps, passes, phases or data structures.
- The spec has its own outline, by what a user can see: placing nodes, placing groups, routing edges, placing labels, honouring pins, choosing among attempts, limits and failures. It does not follow the original's internal division or order, and it does not say how many internal steps the original has.
- The clean side is free to divide the work differently from the spec's outline, and is told so.

**Requirements and preferences.**

- A _requirement_ holds for every output and can be checked on one output: "no edge passes through a node it does not end at".
- A _preference_ is a direction, measured over a corpus: "shorter total edge length is better". Preferences are stated as measurable quantities with a priority order where one is observable. They are never stated as weights, cost terms or formulas from the original.

**Constants.**

- A number may appear in the spec only if it can be observed from outside and matters to a user. It is entered in the **constants register** with its provenance: the public document that states it, or the black-box experiment that measured it.
- The user docs already state some: the padding inside a group, the largest drawing, the limits on a pin's value, the default seeds.
- Prefer to let the clean side measure. Where it is enough to say "the gap between neighbouring nodes is constant; measure it", the spec says that, and the number never crosses.
- Internal tuning values (weights, thresholds, iteration counts, budgets) never cross. The clean engine tunes its own against the metrics.

**Tie-breaks and ordering.**

- The spec requires determinism: the same input gives the same output.
- It may state an ordering that a user can see and rely on, when experiments show it holds: for example, that nodes with no reason to be reordered keep their source order.
- It does not state how the original breaks ties internally, in what order it visits things, or how it draws random numbers. The clean engine defines its own total order and documents it.

**Language.**

- No identifier, file name, type name, internal stage name, error text or test name from the original or the port.
- No pseudo-code, no numbered procedure, no "first … then …" about the engine's inner working.
- Mermaid's own names are used throughout: `LayoutGraph`, `LayoutModel`, group, node, edge, route, label.
- Each statement has an id, so that tests and questions can cite it.

**Evidence.**

- Each statement cites a public document, a black-box experiment, or a Mermaid requirement or decision.
- An experiment is a file: its input, its output in the neutral format, and what was read from them. It is run on the oracle and can be run again.
- A spec author who knows something only from the source designs an experiment that shows it from outside. If no experiment can show it, it is not observable, and it does not belong in the spec.

### Template for one section

```markdown
## S-<nn>: <title, as a user would name it>

**Purpose.** One or two sentences: what the user sees when this works.

**Inputs.** The parts of `LayoutGraph` and of the config this section reads.

**Outputs.** The parts of `LayoutModel` this section decides.

**Requirements.** Hold for every output. One line each.

- S-<nn>.R1 … [evidence]
- S-<nn>.R2 … [evidence]

**Preferences.** Measured over the corpus, in priority order where one is known.

- S-<nn>.P1 … [metric] [evidence]

**Observed values.** Each is a row in the constants register.

| Value | Meaning | Provenance |
| --- | --- | --- |

**Determinism and order.** What a user may rely on. Nothing about internal order.

**Left to the implementer.** What the spec deliberately does not fix.

**Checks.** How each requirement and preference is tested: invariant, metric, or
comparison with the oracle's result.

**Out of this section.** What a reader might expect here and where it is instead.
```

### Example, on a made-up stage

TALA has nothing like this. The stage is invented to show the form.

```markdown
## S-90: Page-break avoidance

**Purpose.** When a drawing is printed on pages of a fixed height, no node is cut in two
by a page boundary.

**Inputs.** The node boxes of a finished `LayoutModel`; `print.pageHeight` (px, unset
means no pages); the diagram's direction.

**Outputs.** The `y` of node boxes and the points of the routes that end on them; the
drawing's height.

**Requirements.**

- S-90.R1 With `print.pageHeight` unset, the model is returned unchanged.
  [Mermaid requirement]
- S-90.R2 No node box contains a multiple of `pageHeight` strictly between its top and
  its bottom. [experiment E-90-1]
- S-90.R3 A node taller than one page starts at a page boundary. [experiment E-90-2]
- S-90.R4 Nodes are only moved down, never up, and never sideways. [experiment E-90-3]
- S-90.R5 The order of nodes from top to bottom is the same before and after.
  [experiment E-90-3]
- S-90.R6 Every requirement of S-20 (routes) still holds after the move.
  [Mermaid requirement]
- S-90.R7 A pinned node is not moved. If it straddles a boundary, the render warns
  `PAGE_BREAK_PINNED` once. [Mermaid decision]

**Preferences.**

- S-90.P1 The drawing grows as little as possible. [metric: height ratio]
  [experiment E-90-4: over 40 inputs the growth was never more than one page height]

**Observed values.**

| Value | Meaning | Provenance |
| --- | --- | --- |
| 8 px | The smallest gap left between a moved node's top and the boundary above it | E-90-5, measured on 40 inputs |

**Determinism and order.** The same model and page height give the same result. Nodes
that needed no move keep their coordinates exactly.

**Left to the implementer.** How the nodes to move are found, in what order they are
handled, and how routes are repaired. Whether nodes below a moved node move by the same
amount or by less.

**Checks.** R2 to R5 are invariants, run on every fixture with a page height. P1 is the
ratio of heights after and before, compared with the oracle's ratio on the same input.

**Out of this section.** Page breaks inside a group's frame: S-91.
```

What the example shows:

- every line can be checked from an input and an output;
- the one number is measured, and says how;
- the section says what is left open, so the implementer does not ask for it;
- nothing says how the original does it.

## Parity and acceptance

### Why not exact parity

The port aimed at output equal to TALA's, byte for byte, and got it. For a clean room that target is the wrong one, for three reasons.

- **Exact output is decided by expression, not by ideas.** Which of two equal candidates wins, in what order things are visited, where a random number is drawn, in what order floating-point numbers are added: these are choices in the code. Matching them all means making the same choices in the same sequence. That is the structure and sequence the clean room exists to avoid.
- **It cannot be done from outside.** A mismatch in a final coordinate says nothing about where the two engines parted. To find out, the implementer needs the intermediate state, which is a stage snapshot, which may not cross. Each mismatch would pull one more internal detail through the gate, until the spec is the code.
- **It is not what users need.** Nobody depends on a node being at 412.5 and not at 410. They depend on the drawing being valid, compact and stable.

So the oracle is used to learn what good looks like and to measure how close we are, not as an answer to reproduce.

### What is required

**Hard requirements, on every fixture of the corpus.**

| Requirement | Check |
| --- | --- |
| The layout is valid | `validateLayout(graph, model)` returns no problem: boxes inside the drawing, nesting right, edge shapes and ends right, labels clear. |
| No overlaps | No two node boxes overlap unless both are pinned. No route passes through a node it does not end at, or through a group that holds neither end. No label overlaps a node or another label. |
| Edge ends on outlines | Every route ends on the outline the diagram draws for that node, in every graph diagram type. |
| Right angles | Before `curve` is applied, every route segment is horizontal or vertical. |
| Pins honoured | Pinned nodes are where the pin rules of D784 and D791 put them, relative to each other, exactly. The pin warnings are as documented. |
| Determinism | The same graph, config and seeds give the same `LayoutModel`, byte for byte, on repeated runs, in Node and in Chromium, Firefox and WebKit. |
| No shared state | Two `createMermaid()` instances do not affect each other (R-ARCH-6). |
| Bounded work | A layout that exceeds its work budget stops, `layered` draws, and the render warns. The engine can stop itself; it does not rely on an input cap alone. |
| Architecture rules | Every v13 rule in AGENTS.md, with no new suppression. |

**Quality, against TALA on the same input.** The metrics are Mermaid's own, defined on `LayoutModel`, and computed by the same code on the oracle's result and on ours. At least:

- the area of the drawing;
- the total length of all routes;
- the number of bends;
- the number of edge crossings (`countCrossings`).

For each metric and fixture, the ratio is ours over TALA's (counts with one added to both, so that zero does not divide). Proposed bar, to be set for good after the first full measurement, as the port's gates were (D772):

- the median ratio is at most 1.05;
- the 90th percentile is at most 1.25;
- no fixture is above 2.0, except those listed with a reason.

Being better than TALA is welcome and needs no listing.

**A blind comparison.** Numbers miss things eyes see. For a sample of fixtures from the held-out set, Knut is shown the two drawings side by side in random order and says which is better, or neither. Proposed bar: the new engine is judged as good or better in at least half.

**Gates.**

- **Size.** At most the MPL package's cap (247,242 B gzip, D787) from the first slice on. At the end the cap is set at the measured size plus 10%. A clean design for graphs of Mermaid's size should come out well below the port.
- **Speed.** Over the bench corpus, no slower than the MPL package, measured as the port's gates are (instruction counts, ratios only). The ratio against `layered` is gated once CI can count again (#1512).
- **Core unchanged.** Core is byte-identical with and without the package.

### The corpus, and a held-out part

- **Sources.** Mermaid's own fixtures only: the graph fixtures of the PR tiers within the size cap, the bench corpus, the pin fixtures, the fixtures of the other graph diagram types, and graphs written new for cases the fixtures miss. None of TALA's own test cases.
- **Baseline.** The oracle lays each one out once, with the default seeds. The results, in the neutral format, and their metric values are committed. They are regenerated only when the corpus changes.
- **Held out.** About a third of the corpus is chosen at random by the integrator before work starts. The clean side never sees the oracle's results for it, and cannot query the oracle with those inputs. Acceptance is measured on that part. This keeps the engine from being fitted to the examples, and it removes the pull towards imitating single drawings.

### How the oracle is used

- **By the spec authors**, for experiments that back spec statements.
- **By the clean side**, to see TALA's result for an input of its own choosing: to measure a gap, to see how a case is handled, to compare metrics. Every query is logged.
- **Whole layouts only.** The interface gives the final layout for a graph and a list of seeds. It gives no intermediate state, no internal score and no trace.
- **No source.** The clean side has the interface, never the oracle's code or TALA's.

## Reuse and rebuild

"Gate" means the item crosses through the gate above. Things that are already part of Mermaid's MIT packages on `mermaid-v13` come with the export.

| Asset | Reuse? | How |
| --- | --- | --- |
| `LayoutEngine`, `LayoutGraph`, `LayoutModel`, the loader and manifest contract | Reuse | Mermaid's own. In the export. |
| Pins in core and shared (`LayoutNode.pin`, the pin helper, `supports: ['pin']`, the pin warnings) | Reuse | Mermaid's own. The config key changes if the neutral key is accepted. |
| Grown-node drawing and edge ends in the renderers (D785, D789) | Reuse | Mermaid's own, in the diagram packages. Their rules are restated in the functional spec; the decision files do not cross. |
| The Mermaid adapter in `packages/layout-tala` | Rebuild | It converts to and from the port's internal graph, which follows TALA's. The new engine reads `LayoutGraph` directly, so most of it is not needed. The plugin glue is written from `layout-elk`. |
| The shape mapping | Rebuild | It maps to D2's shapes. The new engine works from the outlines Mermaid draws. |
| The size cap (D790) | Reuse the rule | Restated in the spec. The numbers are measured again: a faster engine with a real work budget may allow more. |
| Diagnostics for failure and fallback | Reuse the design | New codes with the new prefix. The fallback to `layered` works as it does now. |
| Size gate, speed gate, core-unchanged check | Reuse the method | The bench pattern is Mermaid's own. The files that measure the port are not exported; new ones are written from the pattern used for `layout-elk`. |
| `.mmd` fixtures with `layout: tala` | Reuse as inputs | They are Mermaid's own. While both packages ship, a few get an `ortho` twin; most are renamed at replacement. No fixture is added only to be photographed (AGENTS.md, visual tests). |
| The oracle | Black box only | As a service with the neutral format. Sources stay on the contaminated side. |
| End-to-end goldens for Mermaid's fixtures | Reuse after conversion | Converted to the neutral format by the oracle operator. They become the baseline, not a target to equal. |
| End-to-end goldens for TALA's own test cases | No | TALA's files. They stay with the MPL package. |
| Stage snapshots and their harnesses | No | They mirror the internal stages. They stay with the MPL package and go when it goes. |
| The code that reads TALA's file format | No | A port of TALA code. Used only inside the oracle service. |
| `go-math/` | Reuse, likely | BSD, from Go. Not needed for parity any more, but still useful: `Math.sin`, `Math.pow`, `Math.hypot` and others may differ between JavaScript engines, and determinism across browsers is a hard requirement. Gate: each file's origin. |
| `go-rand/` | Optional | BSD, from Go. Any small seeded generator serves, since TALA's random stream is not reproduced. |
| `go-sort/` | Probably not | It reproduces Go's order among equal elements, which only mattered for parity. The clean engine sorts with total orders. |
| `validateLayout`, `countCrossings` | Reuse | In core. |
| The conformance harness in general (corpus runners, divergence lists) | Reuse | Mermaid's own. The new suite is `packages/conformance/src/ortho/`. |
| The check that edge ends are on drawn outlines | Rebuild or gate | It sits in the port's conformance folder. It is rewritten from its description unless the monitor finds the file free of port detail. |
| User docs `v13/docs/layout-tala.md` | Reuse as a source | Crosses as it is. The new package gets its own page, written on the clean side. |
| The port's spec, decisions D772 and later, tickets and reviews | No | They quote code. What is needed is restated. |
| Process: integration branch, few escalations, model per ticket (D772, D773) | Reuse the rules | Restated in the clean charter. |

## Plan

Tickets are named `CR nn`. **Side**: C is contaminated, N is clean, K is Knut. **Model** follows the rule of D773: Fable where a ticket sets patterns or has no exact feedback loop, Opus for algorithmic work with partial checks, Sonnet for fully specified work. Clean tickets are files in the clean repository, not GitHub issues in `mermaid-js/mermaid-v13`, because the clean side cannot read that tracker. Each has a mirror issue for tracking that holds the title and state only.

### Phase 0: the wall

| Ticket | What | Side | Model | Needs |
| --- | --- | --- | --- | --- |
| CR 01 | Decisions: the proposals below, the name, who is the monitor, whether a lawyer reviews the process | K | | |
| CR 02 | Export tool, deny list, and the scanner with its identifier list | C | Opus | CR 01 |
| CR 03 | Clean container: mounts, network limits, tool permissions, read log, transcript capture, evidence archive | C | Opus | CR 01 |
| CR 04 | Oracle service in the neutral format, with query log and held-out block | C | Opus | CR 01 |
| CR 05 | Clean charter and start prompts | C | Fable | CR 01 |
| CR 06 | Recall probe for each model to be used; record of cutoffs | C | Sonnet | CR 03 |
| CR 07 | Rehearsal: take the made-up section of this spec through the gate, have a clean session implement it, audit the result. Fix what the rehearsal shows. | C and N | Sonnet | CR 02 to CR 06 |

### Phase 1: the spec and the yardstick

| Ticket | What | Side | Model | Needs |
| --- | --- | --- | --- | --- |
| CR 08 | Corpus, with the held-out part chosen and sealed | C | Sonnet | CR 04 |
| CR 09 | Metrics: definition and code, on `LayoutModel` | N | Opus | CR 07 |
| CR 10 | Baseline: the oracle's results and metric values for the corpus | C runs, N receives | Sonnet | CR 08, CR 09 |
| CR 11 | Functional spec: contract, config, diagnostics, limits and fallback | C | Opus | CR 07 |
| CR 12 | Functional spec: placing nodes and groups, directions, pins | C | Fable | CR 07 |
| CR 13 | Functional spec: routes, edge ends, self-loops, parallel edges | C | Fable | CR 07 |
| CR 14 | Functional spec: labels, grown nodes, the choice among attempts | C | Fable | CR 07 |

Each spec ticket includes its experiments, its register rows and its pass through the gate.

### Phase 2: the engine

All on the clean side, on an integration branch of the clean repository.

| Ticket | What | Model | Needs |
| --- | --- | --- | --- |
| CR 15 | Design note: the engine's own architecture, with the papers it draws on. Reviewed by a clean reviewer. | Fable | CR 11 to CR 14 |
| CR 16 | Walking skeleton: package, loader, config, diagnostics; a chain of nodes laid out and valid; size and speed measured | Fable | CR 15 |
| CR 17 | Placement of flat graphs | Opus | CR 16 |
| CR 18 | Groups, nesting and directions | Opus | CR 17 |
| CR 19 | Routing at right angles, edge ends on outlines | Fable | CR 17 |
| CR 20 | Self-loops, parallel edges, routes across groups | Opus | CR 18, CR 19 |
| CR 21 | Labels | Opus | CR 19 |
| CR 22 | Pins | Opus | CR 18 |
| CR 23 | Attempts, selection, the work budget and the fallback | Sonnet | CR 17 |
| CR 24 | The other graph diagram types | Sonnet | CR 20, CR 21 |
| CR 25 | Quality: tune against the metrics until the open part of the corpus meets the bar | Fable | CR 20 to CR 23 |

### Phase 3: audit and release

| Ticket | What | Side | Model | Needs |
| --- | --- | --- | --- | --- |
| CR 26 | Acceptance run on the held-out part; the blind comparison | C runs, K judges | Sonnet | CR 24, CR 25 |
| CR 27 | Similarity audit: tool and reader compare the new code with TALA and the port, structure included. Report to Knut only. | C | Fable | CR 25 |
| CR 28 | Integration into `mermaid-v13`: package, conformance suite, bench gates set, user docs, migration note, changeset | Integrator | Opus | CR 26, CR 27 |
| CR 29 | Evidence pack: ledger, transcripts, read logs, probe results, audit report, provenance note. Knut signs. | C | Sonnet | CR 28 |
| CR 30 | Replacement: deprecate the MPL package, remove what goes with it | Integrator | Sonnet | CR 29, exit criteria |

**If the audit finds a resemblance.** The finding goes to Knut. The clean side is told only which module to write again. A different fresh session writes it from the same spec. If the cause is a spec section that said too much, the section is cut back first.

### Size

Rough, and less certain than the port's estimate was.

- **Code.** The port is about 77,000 lines of TypeScript without tests, because it carries all of TALA at limits far above what a render allows. A clean engine for graphs of up to a few hundred nodes is estimated at 15,000 to 25,000 lines without tests.
- **Spec.** Four functional spec documents, perhaps 100 to 200 statements in all, with one to two hundred experiments.
- **Tickets.** 30, against the port's 26.
- **Effort.** More than the port. Phase 0 and 1 are small and well defined. Phase 2 has no bit-exact answer: CR 19 and CR 25 are research with a measurable goal, and CR 25 may loop many times. Plan for the possibility that the bar is not reached in the first round, and decide then whether to lower the bar, extend the work or stop.

### Exit criteria for replacing the MPL package

All of these:

1. Every hard requirement holds on the whole corpus.
2. The quality bar is met on the held-out part, and the blind comparison is passed.
3. The size and speed gates are set and green.
4. The audit found no resemblance that is still open.
5. The evidence pack is complete and Knut has signed it. If a lawyer's review was chosen in CR 01, it has been done.
6. The package has been published beside the MPL package for at least one alpha release, with no open bug that the MPL package does not also have.
7. The user docs and the migration note are published.

Then `@mermaid-js/layout-tala` is deprecated on npm. One release later `packages/layout-tala`, its stage goldens and its harnesses leave the tree. The oracle tool and the neutral baseline stay, as test tooling.

## Risks

| Risk | What it would mean | What limits it |
| --- | --- | --- |
| The quality bar is not reached | The MPL package stays the shipped one, and the work gave a second, weaker layout | The bar is set on measurements, not hopes. Decide at the end of CR 25. The held-out part keeps the measure honest. |
| The spec says too much | Structure crosses in prose, and the result resembles the original | The black-box test, the gate, the rehearsal, and the audit at the end. |
| The spec says too little | The clean side cannot reach the bar and floods the question channel | Questions are answered by experiments. The clean side has the oracle and can find out for itself. |
| A leak | A clean session reads a denied item | The container makes it impossible, not only forbidden. Logs show it. The session's work is discarded. |
| A human channel | A remark in a review or a prompt carries port detail | The clean side has its own coordinator. Knut's reviews of clean code stay on tests, gates and the spec. |
| Training data | A model reproduces TALA from memory | Cutoff before publication, the recall probe, the audit. Cannot be excluded fully. |
| The window closes | Later models have seen TALA and the port | Start soon, or accept weaker evidence on this point. |
| Patents | Independent code can still infringe | Outside what a clean room can do. Open question below. |
| Cost | Two engines to maintain while both ship | The side-by-side phase is kept short by the exit criteria. |
| Drift of the export | The clean repository falls behind `mermaid-v13` | Each refresh is an export through the same deny list and scan. |
| The baseline in an MIT repository | TALA's results for our inputs are committed as test data | They are measurements of behaviour, in our own format. Named for the lawyer. |

## Proposed decisions

Proposed for Knut. None has an id. Each accepted one becomes a decision file.

1. The clean-room engine is a new package under MIT, beside `@mermaid-js/layout-tala`, not a rewrite in place.
2. It uses a new layout name, config section and diagnostic prefix, and does not claim `tala`, as a name or as an alias.
3. The pin map moves to a layout-neutral config key; `tala.pins` stays as a second spelling while the MPL package ships.
4. Compatible means the same contract and quality within a margin. Output equal to TALA's is a non-goal.
5. The two sides, the roles, and the rule that nobody changes sides.
6. The clean side works in a separate repository made by export, in a container with no web access and no access to the mermaid-v13 tracker, with its own coordinator.
7. What may cross and what may not, and the four-step gate with its ledger.
8. Results cross only in the neutral format (`LayoutGraph` in, `LayoutModel` out). Stage snapshots, TALA's own test cases and TALA's internal score do not cross.
9. The rules for the functional spec: the black-box test, evidence for every statement, the constants register, no internal order or tie-breaks.
10. Clean sessions use models whose stated training cutoff is before TALA's publication, each with a recorded recall probe.
11. Acceptance: the hard requirements, the quality bar on a held-out third of the corpus (median 1.05, 90th percentile 1.25, none above 2.0 unlisted), and the blind comparison. The numbers are set for good after the first full measurement.
12. The gates: size at most the MPL package's cap, then measured plus 10%; speed no slower than the MPL package.
13. A similarity audit, reported to Knut only, before the package is integrated.
14. The exit criteria for deprecating the MPL package.
15. The clean track runs under the rules of D772 and D773 (integration branch, few escalations, a model per ticket), restated in the clean charter.

## Open questions for Knut

1. **The name.** `ortho` is a placeholder. What is the layout called?
2. **A lawyer.** Should a lawyer review this process before Phase 0 ends, the evidence pack at the end, both, or neither? The spec is written so that either review has what it needs.
3. **Who is the monitor?** An AI session with a checklist, with you sampling; or a person. If a person, who?
4. **Your own role.** You are treated as contaminated. Do you accept that your reviews of clean code stay on tests, gates and the spec, and that the clean side gets its own coordinator, which you address only through gate-passed text?
5. **Is the repository public?** If `mermaid-js/mermaid-v13` is public, the port has been readable since the branch was pushed, and the window for models that have not seen it is shorter.
6. **TALA's publication date.** The epic says September 2026. The exact date decides which models qualify. Can you confirm it?
7. **Terrastruct.** #1533 records that you chose MPL-2.0 over asking them for MIT. Should they be told about the clean-room work, asked nothing, or asked for a statement that they do not object? A statement would be worth more than any process.
8. **Patents.** Do we look for patents on TALA's methods, ask Terrastruct, or accept the risk?
9. **The `tala` name on the MPL package.** The clean package avoids it. Does the existing package's use of the name need checking too?
10. **The bar.** Are the proposed margins and the blind comparison the right kind of bar? If the engine reaches the hard requirements but not the quality bar, is a weaker MIT layout still wanted, or does the work stop?
11. **The neutral pin key.** Accept it, and under what name? Or does the new package read `ortho.pins`?
12. **When.** The training-data argument says soon. The port is not merged yet (#1508). Does the clean track start before the MPL package has shipped, or after?
13. **Where the evidence lives.** The archive holds contaminated transcripts with TALA code, so it is private. Who keeps it, and for how long?
14. **The size cap.** With a work budget that can stop a layout, may the limit of 200 nodes and 200 edges (D790) be measured again and raised for the new engine?
