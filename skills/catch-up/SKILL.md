---
name: catch-up
description: Use when the user asks to "catch up" or "catch me up" on an older thread, branch, or PR/MR.
disable-model-invocation: true
---

# Catch Up

Get the user back into flow on a stale thread, branch, or PR/MR with minimal
cognitive load, or clear it out when the work is no longer needed.

## Permissions

This request grants, for this task only, permission to:

- close this thread's own open PRs/MRs and obsolete issues opened for this work;
- post the close reason on this thread's PR/MR and the handoff comment on a
  teammate's superseding PR/MR;
- rebase this thread's feature branch onto its latest base branch and push it
  with `--force-with-lease=refs/heads/<branch>:<pre-rebase-remote-sha>`;
- stop processes and remove temporary resources started by this task, strictly
  by recorded handle.

It never covers merging any PR/MR, enabling auto-merge, closing or modifying a
teammate's PR/MR, pushing to the default branch or another branch, discarding
uncommitted user edits, or removing unhandled or shared resources. Harness
approval prompts still apply.

## Tools

Use `gh` for GitHub, or load `glab-cli` for GitLab or `forgejo-cli` for
Forgejo, to run host commands. When a PR/MR exists for this branch, load
`watch-pr-mr` and read its live state with `pr-mr-watch snapshot`. Follow
`git-working-agreement` for Git operations, and format every PR/MR comment with
`leaving-pr-mr-comments`.

## 1. Check whether the work is still needed

Fetch the latest remote state and verify against the live host and the current
base branch (the PR/MR target branch, or the default branch when no PR/MR
exists):

- Was this thread's PR/MR already merged or closed?
- Does the problem still exist on the base branch, or was it fixed, removed, or
  made obsolete by newer code?
- Is a teammate already further along, with a merged fix or a further-along open
  PR/MR?
- Is the work still significant enough to deserve the user's attention?

Choose **DROP** only when live evidence clearly shows the work is already done,
superseded, or obsolete. Choose **CONTINUE** when the work is still needed or
when dropping is a borderline call.

## 2A. DROP: close, notify, clean up

1. **Close:** Close this thread's open PRs/MRs (skip any already merged or
   closed) and obsolete issues opened for this task, with a one-line reason.
   Format every PR/MR comment with `leaving-pr-mr-comments`. When closing in
   favor of a teammate's open PR/MR, leave the shared bug or feature issue open
   for their PR/MR to close.
2. **Notify:** When closing in favor of a teammate's open PR/MR, comment on
   their PR/MR with `leaving-pr-mr-comments` linking our closed PR/MR, stating
   ours was closed in favor of theirs, and asking them to let the user know
   directly if theirs will not merge.
3. **Clean up:** Stop processes and remove temporary resources started by this
   task (dev servers, `pr-mr-watch` watchers, tunnels, preview processes,
   temporary databases, temporary branches or scratch worktrees) strictly by
   recorded handle: task ID, PID after checking its command line, or exact
   database, branch, or worktree name. Never kill or delete by port, process
   name, or pattern. Leave shared data, unhandled items, and uncommitted user
   edits untouched, and list them in the receipt.
4. **Receipt:** Verify every close and comment returned success from the host,
   then post a brief receipt with the drop reason, links to closed or
   superseding PRs/MRs and issues, what you cleaned up, and anything left
   untouched. On any failure, report the blocker and exact partial state instead
   of claiming the drop succeeded.

## 2B. CONTINUE: modernize and summarize

1. **Modernize:**
   - Inspect base-branch commits since divergence for conceptual conflicts such
     as changed APIs, broken invariants, or deleted or moved paths. A clean
     rebase does not prove the implementation still fits.
   - If the goal still holds but the implementation no longer fits, stop before
     pushing and note the smallest credible rework in the summary.
   - When the branch has an open PR/MR and is behind its base:
     - If `pr-mr-watch snapshot` reports `auto_merge` as `true`, stop before
       pushing and flag it in the summary so pushing does not trigger an
       unintended merge.
     - Check branch ancestry against the remote tip: start from the remote tip
       when it is ahead of local; if local and remote histories have diverged,
       stop before rebasing or pushing and report both tips in the summary.
     - Rebase onto the freshly fetched base (use a disposable worktree when the
       active worktree has uncommitted user edits, and remove that disposable
       worktree when done).
     - Verify intent with `git range-diff` and run focused repository checks
       for the touched area. If checks fail, stop before pushing and report the
       failure.
     - Push to the verified PR/MR head remote with
       `git push --force-with-lease=refs/heads/<branch>:<pre-rebase-remote-sha> <remote> HEAD:refs/heads/<branch>`.
   - When no PR/MR is open, rebase a clean local branch onto the latest base
     when behind and run focused checks; leave uncommitted user edits
     untouched and do not push.
2. **Summarize (ELI5):** Summarize in plain English so the user can scan it in
   15 seconds, without commit logs or diff play-by-play:
   - **What this is:** one sentence on the problem and why it still matters.
   - **Where it's at:** PR/MR or issue link, what is built, rebase or rework
     status, and live CI and review state.
   - **What's left:** 1 to 3 bullets on actual blockers or remaining work.
   - **Next step:** one concrete action or single decision, recommendation
     first.
