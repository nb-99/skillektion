For GitHub repository lookups, run read-only `gh` commands directly
(`gh repo/issue/pr/release/run/workflow view|list`,
`gh pr diff|checks|status`, `gh search`, or GET-only `gh api` without
`-X`/`--method`, `-f`/`-F`, `--input`, `graphql`, or `--web`). Do not
pipe or redirect shell output; use `gh` flags such as `--limit`,
`--json`, `--jq`, and `-H 'Accept: application/vnd.github.raw+json'`
instead.
