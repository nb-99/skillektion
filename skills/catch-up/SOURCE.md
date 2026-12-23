# Source

This skill adapts `skills/catch-up` from
[`t3dotgg/tstack`](https://github.com/t3dotgg/tstack) at commit
`b4260d887cf22bd26617cdf86847138577d46414`.

It keeps upstream's core: checking live remote and host state to decide between
**DROP** and **CONTINUE** (choosing **DROP** only on clear evidence), closing
only this thread's own PR/MR and obsolete issues while leaving shared issues
open for a teammate's open PR/MR, posting the teammate handoff comment,
strictly handle-based resource cleanup, conceptual conflict checks with
`git range-diff` and `--force-with-lease` against the pre-rebase head SHA, and
the 15-second four-part ELI5 summary.

It changes the following:

- Makes the skill manual-only (`disable-model-invocation: true` and
  `allow_implicit_invocation: false`) so casual uses of "catch up" do not
  trigger pre-authorized external writes.
- Structures bounded authorization and explicit exclusions in a `Permissions`
  section consistent with `drive-to-ready`, specifying an explicit refspec push
  with `--force-with-lease=refs/heads/<branch>:<pre-rebase-remote-sha>`,
  forbidding automatic merges, default-branch pushes, and discarding dirty
  edits, and keeping harness approval prompts active.
- Extends host support from GitHub to GitLab and Forgejo (`gh`, `glab-cli`,
  `forgejo-cli`), reads live PR/MR state with `watch-pr-mr`'s
  `pr-mr-watch snapshot`, follows `git-working-agreement` for rebasing, and
  replaces `leaving-pr-comments` with `leaving-pr-mr-comments`.
- Skips redundant closes when this thread's PR/MR was already merged or closed,
  skips no-op rebases when already up to date, stops when local and remote
  histories have diverged, removes disposable worktrees created during
  modernization, and stops before pushing if focused checks fail or if
  `pr-mr-watch snapshot` reports `auto_merge` as `true`.
- Removes the T3 Code tools `unwatch_pull_request` and `t3_thread_organize`
  (`settle`), listing `pr-mr-watch` under handle-based process cleanup and
  ending **DROP** with a receipt or failure report.

Licensed under the MIT terms in `LICENSE.upstream`.
