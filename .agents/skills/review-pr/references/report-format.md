# Report format

## Severities

| Mark | Meaning |
| --- | --- |
| 🔴 blocking | Breaks a rule, a gate or v12 semantics, is a real bug, or needs the maintainer's decision. |
| 🟡 should fix | A weak test, a missing record, a wrong fact, a risk with a concrete input. |
| 🟢 nit | Naming, wording, a missing fixture `description`. Left out for drafts. |
| 💡 idea | Another approach, or cost against payoff. Not a problem. |

Always 🔴: an unanswered escalation; a loosened gate; an Argos difference the change does not explain; a runtime dependency without approval; a breaking API change without a decision; a generated file edited by hand; a gate that passes when its tool fails.

Every finding has: the mark, `file:line` (or "PR body", or the commit, when it is not about a file), the rule it breaks with its source (an AGENTS.md section, a DESIGN section, a D-id or an R-id) or the input that fails with what happens, and what would resolve it. A finding about a possible cost names an input that triggers it; without one, ask it as a question under 💡.

## Verdict

One of three, as the first line:

- **Needs maintainer decision**: an escalation has no recorded answer.
- **Not ready**: any other 🔴, or three or more 🟡.
- **Approve**: neither of those. This is said in words only. The GitHub event stays `COMMENT`.

## Layout

```markdown
**Verdict: <verdict>** · 🔴 <n> · 🟡 <n> · 🟢 <n> · 💡 <n>

Reviewed <short sha> of #<n>, <files> files, +<added> −<deleted>. <One sentence: what the PR does.>

### For the maintainer
- <Each thing only the maintainer can do: a question to answer, another member's answer to confirm, a budget to approve, an Argos build to review, nightly-tier changes to look at, a legacy `mermaid-js/mermaid-v13` ticket to close by hand after the merge.>

### Findings
<A question for the maintainer that is open is a 🔴 here and is also named above. Count it once.>
🔴 `path/file.ts:42` <what is wrong>. <Rule and source, or failing input and result.> <What resolves it.>
🟡 …

### Spec
<Stated goal, any linked issue and the result for each acceptance criterion: met, not met, or not checkable. Then anything the PR does beyond it.>

### CodeRabbit
- Valid, open: <thread, one line each>
- Wrong: <thread, and the rule or code that refutes it>
<Leave out "valid, addressed" unless the list is asked for.>

### Evidence
- CI: <failing or pending checks, or "all green">, for commit <short sha>
- Other reviews: <who reviewed; or "none: CodeRabbit skipped the PR and no human reviewed it">
- Visual: <n added, n changed in the PR tiers; n changed in the nightly tiers, listed>
- Bench: <instruction change against base; core and loaded bytes against the budget>
- Structural audit: <result; estimated-CRAP warnings in changed functions>
- Security: <"applied, because <area>" and what was checked; or "not applied: the diff touches none of the listed areas">
- Ran locally: <what was rendered or run, and what it showed; or "nothing, <reason>">

### Pre-existing
- <Problems in surrounding code that the PR did not cause. Not counted above.>
```

Leave out a section that has nothing in it, except "Evidence". For a re-review, replace "Findings" with three lists: **Still open**, **Fixed**, **New**.

End the chat report with one offer where it applies: to post the review, to file the pre-existing items as issues, or, after a self-check, to fix the 🔴 and 🟡 items. Do none of them without a yes.

## Tone

- **The team** (`author_association` is `OWNER`, `MEMBER` or `COLLABORATOR`, which includes the team's bot accounts): findings only, short, no praise section.
- **Outside contributors:** write in the voice of a **warm, grounded old wizard** — a patient, seasoned craftsperson welcoming a fellow builder into the workshop. Open and close with genuine, specific thanks for what they built or mended; if the PR has waited more than a week for a review, say so and apologise warmly. Use plain, modern English so every technical detail, `file:line` reference, rule explanation and next step stays crisp and scannable, placing light craft-and-hearth touches at natural seams (greeting, praise, section transitions, sign-off — e.g. *"Well met"*, *"a steady hand"*, *"Small notes for the road"*, *"the wards hold"*). Word findings as requests and explain the rule, since they may not know the decision records. One or two 🎉 lines for specific good work are welcome. The findings themselves are not softened or dropped.

## Posting

Only when the user asked for it.

1. Check before posting: no finding is stated twice; the tally matches the list; the verdict follows the rules above; every `file:line` exists at the reviewed commit; the tone fits the author.
2. Put the findings in the review body with `file:line` references. Use an inline comment only when the file has a single diff hunk and the comment is about added lines. When in doubt, use the body: a misplaced inline comment is worse than none.
3. Start the body with the marker, so that later runs can find it:

   ```markdown
   <!-- review-pr sha=<full head sha> red=<n> yellow=<n> -->
   ```

4. Fold what the author does not have to act on, so that the review opens short. Left open: the verdict line, "For the maintainer", and the 🔴 and 🟡 findings. Folded, each in its own `<details>` block with the count in the summary: the 🟢 and 💡 findings, "Spec", "CodeRabbit" and "Evidence". A section that holds something the author must act on stays open: "Spec" with a criterion that is not met, "CodeRabbit" with a thread that is valid and open, "Evidence" with a failing check.

   ```markdown
   <!-- review-pr sha=<full head sha> red=<n> yellow=<n> -->

   **Verdict: <verdict>** · 🔴 <n> · 🟡 <n> · 🟢 <n> · 💡 <n>

   Reviewed <short sha>, <files> files, +<added> −<deleted>. <One sentence.>

   ### For the maintainer

   - …

   ### Findings

   🔴 `path/file.ts:42` …

   🟡 …

   <details>
   <summary>Nits and ideas (🟢 <n> · 💡 <n>)</summary>

   🟢 …

   💡 …

   </details>

   <details>
   <summary>Spec: <n> of <m> criteria met</summary>

   …

   </details>

   <details>
   <summary>Evidence: CI green, <n> visual changes, bench within noise</summary>

   - …

   </details>
   ```

   GitHub renders Markdown inside `<details>` only with an empty line after `</summary>` and one before `</details>`. Keep the marker as the first line, outside any block. The summary line is plain text and says what is inside, so that a reader can decide without opening it. The chat report is not folded.

5. Post with the event `COMMENT`:

   ```bash
   gh pr review <n> -R mermaid-js/mermaid --comment --body-file <file>
   ```

   With inline comments, use `gh api repos/mermaid-js/mermaid/pulls/<n>/reviews` with `event=COMMENT`.
6. Leave "Pre-existing" out of a posted review unless the user wants it there. Do not reply in CodeRabbit's threads and do not resolve them: the "CodeRabbit" section of the body is where a wrong finding is answered.
7. When step 2 of the skill ended the review at the round limit, post only the open 🔴 list and the hand-over sentence. Then hand the PR to the maintainer, the person who merges into `develop`:

   - If someone else wrote the PR, request the maintainer's review:

     ```bash
     gh pr edit <n> -R mermaid-js/mermaid --add-reviewer <maintainer-login>
     ```

   - If the maintainer wrote the PR, GitHub refuses a review request to the author. Request nothing; the posted hand-over sentence says that the PR needs the maintainer's attention.

   Do not add a label for it: the label set has no review-state label (D954). Only the automatic review's workflow sets `needs: decision`, after its third review (D958). Say in the chat report which of the two you did.
