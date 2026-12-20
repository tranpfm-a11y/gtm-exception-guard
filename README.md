# GTM Exception Guard

A Google Tag Manager tag can start firing on internal traffic if someone
removes its exclusion trigger. This GitHub Action flags that change in a pull
request, even when the tag was also renamed. Choose which tag IDs should
block the build. All other findings are warnings.

By [Nam Tran](https://nam-tran.de/tracking-beratung/) · MIT license

Nam Tran can help you check tag triggers and exceptions in Google Tag Manager.

## Install and use

Use a dedicated self-hosted runner in a private repository with trusted
contributors. Have your own trusted process place two UTF-8 JSON exports
from the same GTM container on the runner before the job starts. Key each
file by the corresponding commit SHA so concurrent reviews cannot mix files.
Keep the exports outside the checkout. The action needs no checkout, npm
install, GTM credentials or GitHub token permissions.

Save this workflow as `.github/workflows/gtm.yml` in the private repository.
Adjust the paths and replace `41` with a tag ID you want to protect.

```yaml
name: Review GTM exceptions
on: pull_request
permissions: {}
jobs:
  compare:
    runs-on: [self-hosted, linux]
    steps:
      - uses: tranpfm-a11y/gtm-exception-guard@v1.0.0
        with:
          before: /srv/gtm/${{ github.event.pull_request.base.sha }}.json
          after: /srv/gtm/${{ github.event.pull_request.head.sha }}.json
          fail_on_tag_ids: '41'
```

| Input | Meaning |
| --- | --- |
| `before` | Required local file path for the approved baseline. |
| `after` | Required local file path for the proposed change. |
| `fail_on_tag_ids` | Optional comma-separated list such as `'41,52'`. Omit it or leave it empty to warn only. |

## Read a finding

```text
Removed GTM exception at containerVersion.tag[0].blockingTriggerId[1] in before.
```

Open the **baseline** export and look up the second exception on the first
tag. Indexes start at zero. In the synthetic example this is trigger `91`
on tag `41`. Check the proposed tag with that same ID, even if its position
changed. Restore the exception if its removal was unintended.

| Result | Exit code |
| --- | --- |
| No finding, or warnings only | 0 |
| At least one selected tag lost an exception | 1 |
| The action could not compare the inputs | 2 |

## Scope and privacy

- Both files must have a `containerVersion.tag` array with unique `tagId`
  strings. Trigger lists contain string IDs. Missing lists count as empty.
  Use IDs without whitespace or commas.
- For each tag ID present in both files, the action compares the
  **nonempty set** of `firingTriggerId` values. If it is unchanged, each
  missing `blockingTriggerId` produces one finding. Order and names do not
  matter. New or deleted tags, changes to firing IDs and edits to trigger
  definitions are outside this check.
- The Marketplace action `gtm-users` manages GTM user permissions. This
  action reads two local files and never accesses a GTM account.
- There are no network calls, uploads, telemetry or generated reports.
  GitHub receives the job status and logs. Annotations contain only array
  positions and severity. Workflow inputs such as paths and selected IDs
  can appear in the runner's step log. Use generic paths and a masked
  secret for sensitive selections. An empty selection disables blocking.
- Keep real exports out of public repositories and artifacts. Never run
  untrusted pull requests on a runner with access to private exports.

## Test locally

With Node.js 20 or later, run `node --test` from the repository root.
All fixtures are fictional. To try the action directly in a POSIX shell, run

```sh
INPUT_BEFORE=test/fixtures/before.json \
INPUT_AFTER=test/fixtures/removed.json \
INPUT_FAIL_ON_TAG_IDS=41 node index.js
```

Expect one error for tag `41`, one warning for tag `52` and exit code 1.
Change `removed.json` to `renamed.json` to see a passing check.

## Kurz auf Deutsch

Die Action vergleicht zwei lokale GTM-Exporte auf einem eigenen Runner.
Bleiben die auslösenden Trigger gleich, meldet sie entfernte Ausnahmen
mit ihrer Position im alten Export. Nur Treffer für die unter
`fail_on_tag_ids` ausgewählten Tag-IDs stoppen den Build. Eine reine
Umbenennung bleibt ohne Meldung. Echte Exporte gehören nie ins öffentliche Repo.
