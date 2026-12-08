# moon-ci-retrospect

Local GitHub Action, run by `.github/workflows/ci.yml` right after `moon ci`. Adapted from [appthrust/moon-ci-retrospect](https://github.com/appthrust/moon-ci-retrospect) and [bradleyayers/moon-ci-retrospect](https://github.com/bradleyayers/moon-ci-retrospect) (MIT), via flowbase.

- Prints every task moon ran in its own collapsible log group, with a status badge and duration: passed and cached first, failures last, so the failure is at the bottom of the log.
- Fails when any task failed or the `moon ci` step failed, so GitHub expands this step instead of the raw `moon ci` output.

## Details

- Reads `.moon/cache/ciReport.json` (falling back to `runReport.json`) and each task's `stdout.log`/`stderr.log` under `.moon/cache/states/<project>/<task>/`.
- No runtime dependencies: it runs before or without `node_modules`, on the Actions `node24` runtime, which strips TypeScript types natively.
