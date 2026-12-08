# Mermaid layout review

8 December 2026 · All five pull requests target `develop`. Select an image to open it at full resolution.

## #9100· Composite-state transitions

Hold in draft. Bench gates and three unit-test shards failed. Follow A1 → Target and A3 → Target around T4. The proposed routes enter opposite sides of the Target frame. The rounded comparison keeps the curve setting fixed so you can judge those detours. [Open the PR](https://github.com/mermaid-js/mermaid/pull/9100).

### With rounded transitions

[![With rounded transitions — Before and after](1679-rounded-comparison.png)](1679-rounded-comparison.png)

### With the previous basis default

| Before | After |
| --- | --- |
| [![With the previous basis default — Before](1679-before.png)](1679-before.png) | [![With the previous basis default — After](1679-after.png)](1679-after.png) |

## #9097· Clearance beside a diamond or state note

Draft. CI is green. Follow the edge past the diamond and beside the note. With basis curves, the edge used to cut into the neighbouring shape. The rounded state-note example looks identical on both sides. [Open the PR](https://github.com/mermaid-js/mermaid/pull/9097).

### Flowchart diamond

| Before | After |
| --- | --- |
| [![Flowchart diamond — Before](1681-before.png)](1681-before.png) | [![Flowchart diamond — After](1681-after.png)](1681-after.png) |

### State note with basis curves

| Before | After |
| --- | --- |
| [![State note with basis curves — Before](1670-before.png)](1670-before.png) | [![State note with basis curves — After](1670-after.png)](1670-after.png) |

### State note with rounded corners

[![State note with rounded corners — Before and after](1670-rounded-comparison.png)](1670-rounded-comparison.png)

## #9098· Subgraph border attachment

Draft. CI passed. Argos has four changed screenshots to review. Look at where the edge starts beside the subgraph title. The fix attaches it to the frame, closing the gap above the line. [Open the PR](https://github.com/mermaid-js/mermaid/pull/9098).

### Subgraph to its child

| Before | After |
| --- | --- |
| [![Subgraph to its child — Before](1678-before.png)](1678-before.png) | [![Subgraph to its child — After](1678-after.png)](1678-after.png) |

[Review all visual changes in Argos](https://app.argos-ci.com/mermaid/mermaid/builds/10073)

## #9099· Fan-out arrowheads

Ready for review. Checks are green. Look at the arrows into C and E. The straight segment before each arrowhead grows from 1.12 px to 6.50 px. The review follow-up covers reversed edges and source arrows. [Open the PR](https://github.com/mermaid-js/mermaid/pull/9099).

### Five-way fan-out

[![Five-way fan-out — Before and after](1667-rounded-comparison.png)](1667-rounded-comparison.png)

## #9103· Rounded state transitions

Draft. CI passed. Argos has 30 changed screenshots to review. Look below the choice diamond and above the final state. The branches switch from sweeping basis curves to horizontal and vertical segments with rounded bends. [Open the PR](https://github.com/mermaid-js/mermaid/pull/9103).

### State choice

[![State choice — Before and after](state-rounded-comparison.png)](state-rounded-comparison.png)

[Review all visual changes in Argos](https://app.argos-ci.com/mermaid/mermaid/builds/10081)
