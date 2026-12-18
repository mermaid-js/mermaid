# tools/labels

The label set of `mermaid-js/mermaid` lives in `.github/labels.yml` (D954). This package reads that file, generates the labeler rules and label docs (`pnpm gen:labels`), and holds the scripts the label workflows run.

## Running migration step 2

Step 2 renames the old labels onto the new names and creates the missing ones. A maintainer runs it by hand from a checkout of `develop`, with `gh` signed in as an account that may edit labels. No workflow runs it.

`sync-cli.ts --apply` sends the plan's renames first, then its creates. It never deletes, never updates a label that keeps its name, and leaves a blocked rename (both names exist) to a person. It stops at the first failed call and prints what it did. The plan is recomputed on every run, so running it again sends only what is left.

Disable the fuzz and fallow nightlies first, then wait until neither has a run that is requested, waiting, pending, queued or in progress. A red run during the renames would make its old label again and open a second tracker (D954).

```bash
R=mermaid-js/mermaid
env -u GITHUB_TOKEN gh workflow disable fuzz-nightly.yml -R $R
env -u GITHUB_TOKEN gh workflow disable fallow-nightly.yml -R $R
# Wait until this prints nothing. --all is needed: without it gh does not find a disabled workflow.
for w in fuzz-nightly.yml fallow-nightly.yml; do
  for s in requested waiting pending queued in_progress; do
    env -u GITHUB_TOKEN gh run list -R $R --all --workflow $w --status $s --json databaseId,status --jq '.[] | "\(.databaseId) \(.status)"'
  done
done
REPO=$R env -u GITHUB_TOKEN pnpm exec tsx tools/labels/src/sync-cli.ts --apply --dry-run   # read every call
REPO=$R env -u GITHUB_TOKEN pnpm exec tsx tools/labels/src/sync-cli.ts --apply             # rerun it if it stops
REPO=$R env -u GITHUB_TOKEN pnpm exec tsx tools/labels/src/sync-cli.ts                     # the report must show Create 0, Rename 0 and Rename blocked 0
env -u GITHUB_TOKEN gh variable set LABELS_LIVE --body true -R $R
env -u GITHUB_TOKEN gh workflow enable fuzz-nightly.yml -R $R
env -u GITHUB_TOKEN gh workflow enable fallow-nightly.yml -R $R
```

`LABELS_LIVE` is set only after the report shows Create 0, Rename 0 and Rename blocked 0. A blocked rename means both names exist: a person moves the old label's issues onto the new one and deletes the old label, and then the report is read again. Set earlier, the label workflows would add the new names first, GitHub would create them bare, and the renames would be blocked.
