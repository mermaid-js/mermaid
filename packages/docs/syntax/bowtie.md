---
description: 'Draft Bowtie barrier-analysis syntax for supplied threats, controls, a top event and consequences.'
---

# Bowtie barrier analysis

This page accompanies a draft v13 diagram plugin for
[proposal #8841](https://github.com/mermaid-js/mermaid/issues/8841). The type is not
part of a released Mermaid version. The proposed branch includes native registry
and editor integration. A base-API host can register `@mermaid-js/diagram-bowtie`
explicitly as described in the package README.

A Bowtie diagram separates the hazard context, the event at which control is
lost, threats before that event and potential consequences after it. Preventive
barriers lie on threat paths; mitigative barriers lie on consequence paths.
The arrows represent supplied possible progression. Their presence establishes
neither causation nor the effectiveness of a control.

## First example

```text
bowtie-beta
title "Synthetic service notification"
accTitle: Notification barriers
accDescr: A supplied threat, preventive barrier, top event, mitigative barrier and consequence.
hazard H "Time-sensitive notifications"
topEvent TOP "Notification unavailable at review"
threat T "Routing mismatch"
preventiveBarrier P "Validate the route"
mitigativeBarrier M "Use an alternative channel"
consequence C "Delayed simulated review"
threatPath T --> P --> TOP
consequencePath TOP --> M --> C
```

The example remains a text block while the proposal is unreleased, so a deployed
documentation site does not require this draft type. The same source is an
executable fixture under `e2e/diagrams/bowtie/pr-check/`.

## Declarations

Each declaration is a type, a unique identifier and a double-quoted label.
Identifiers start with a letter, have at most 64 characters and may then contain
letters, digits, underscores or hyphens. Statement keywords are reserved.
Labels use JSON string escaping and may contain explicit line breaks as `\n`.

| Statement | Meaning | Number |
| --- | --- | --- |
| `hazard H "Context"` | The hazard being considered | Exactly one |
| `topEvent TOP "Loss of control"` | The central loss-of-control event | Exactly one |
| `threat T "Initiating condition"` | A potential initiating condition | At least one |
| `preventiveBarrier P "Control"` | A control before the top event | Zero or more |
| `mitigativeBarrier M "Recovery"` | A control after the top event | Zero or more |
| `consequence C "Potential outcome"` | A potential outcome after the top event | At least one |

The hazard is drawn above the top event as context. It is not an initiating
threat, a consequence or a member of an ordered path.

## Paths and gaps

`threatPath` starts at a threat, passes through zero or more preventive barriers
and ends at the top event. `consequencePath` starts at the top event, passes
through zero or more mitigative barriers and ends at a consequence. Serial
barriers appear in their authored order in separate columns.

```text
threatPath T --> P1 --> P2 --> TOP
consequencePath TOP --> M1 --> C
```

Paths without barriers are valid and expose a supplied gap:

```text
threatPath T --> TOP
consequencePath TOP --> C
```

Different threats and consequences form independent rows. Every threat,
consequence and barrier must occur in exactly one path; the top event is the
shared centre. This initial port diagnoses shared controls or reused endpoints
explicitly. Their representation is a follow-up syntax/layout decision, not an
assumption about independent control effectiveness.

Declarations can occur after the path that refers to them. IDs must nevertheless
be defined in the same diagram. Cyclic/repeated paths, unknown references,
duplicate declarations, orphan controls and a barrier on the wrong side produce
diagnostics at the original source range and prevent rendering.

## Labels and accessibility

Node labels and the visible title follow Mermaid's shared label rule. A quoted
markdown string formats emphasis:

```text
preventiveBarrier P "`**Confirm** the destination`"
```

Plain labels keep emphasis marks as written by default and issue the standard
`MARKDOWN_NOT_READ` warning. Set `markdownAlwaysOn: true` globally or
`bowtie.markdownAlwaysOn: true` to read all authored labels as markdown. The fixed
type headings keep their ordinary formatting. JSON `\n` escapes create line
breaks in both modes.

Use `title …` or front matter `title:` for the visible title, `accTitle: …` for
the accessible name, and `accDescr: …` or a multiline `accDescr { … }` for the
accessible description. `%%` comments and configuration directives use Mermaid's
normal preprocessing. Comments inside quoted declaration labels remain text.

If no accessible name is supplied, the visible title or “Bowtie barrier analysis”
names the SVG. Without an authored description, the plugin lists the complete
supplied hazard and ordered paths as a reading alternative. Each node also has
a title containing its declared type, ID and complete label.

The layout measures and wraps labels. SVG dimensions remain intrinsic; hosts
should provide keyboard-accessible horizontal scrolling for a wide diagram.
Colours and fonts follow Mermaid theme variables. This draft adds no
diagram-specific theme variables; its configuration section exposes the shared
`markdownAlwaysOn` switch.

## Current limits

This first port supports independent typed paths. It rejects attributes such as
`status=…` or `evidence=…`, general-purpose `node`/`edge` syntax, shared path nodes
and unsupported statements. It does not calculate probabilities, assign risk
scores or assess evidence. Those broader rcagent contracts remain in the
downstream application.

The renderer is a representation tool. It does not certify an investigation,
validate a real-world assertion or establish clinical or operational suitability.
