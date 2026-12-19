---
name: watch-pr-mr
description: Wait on a pull or merge request's CI, review bots, and reviews, and act on what arrives. Use when asked to watch, monitor, or babysit a PR/MR on GitHub, GitLab, or Forgejo.
---

# Watch a PR/MR

If the host gives you a `pr-mr-watch` path, use it for every example below.
Otherwise, run `scripts/pr-mr-watch` by its absolute path in this skill
directory. The bundled script needs Python 3.

Use the canonical HTTPS PR/MR URL for REF. The watcher needs a working CLI
login: `gh` for GitHub, `glab` for GitLab, or `fgj` for Forgejo, whose
reference also uses `fj`. For actions such as marking a PR/MR ready,
turning off auto-merge, requesting a review, replying to or resolving a
thread, and rerunning a job, read the host reference:
[GitHub](references/github.md), [GitLab](references/gitlab.md), or
[Forgejo](references/forgejo.md).

## Read the state

Run `pr-mr-watch snapshot REF` first. The JSON has the same fields
on every host. Its `gate` sorts what stands between the PR/MR and merging by
who has to act:

- `blockers` are yours: failing checks, conflicts, a branch behind its base,
  review threads awaiting your reply, and host-specific merge blocks.
- `pending` clears on its own: running or unreported required checks,
  requested bot reviews, and host-side merge checks.
- `human` needs a person: a missing approval or requested changes.

`gate.verdict` is `blocked`, `pending`, `waiting-for-review` (only `human` is
left), or `ready`. It ignores the draft flag, which `gate.draft` reports.
`items` lists comments, reviews, and thread comments with their author, URL,
and `thread` handle. Handle the existing blockers and unanswered items before
you wait.

## Wait

```sh
pr-mr-watch wait REF [--until ready|green|any-change] [--timeout 3000] [--settle 120]
```

- `ready` (default): wait until the verdict is `ready` or
  `waiting-for-review`. Use it to babysit. It never exits 0 within `--settle`
  seconds of starting, so the reviews and workflows that a push or the ready
  flip starts can register first.
- `green`: wait for checks only. Required checks count when the host reports
  them, otherwise all checks. Conflicts and closing still exit 1.
- `any-change`: return 0 on the first event, whatever it is.

The script prints one line per event and exits at the first event that needs
you, so it works as a background command that notifies on completion or as
one long foreground command. Set the harness timeout above `--timeout`.

| Exit | Meaning |
| --- | --- |
| 0 | The condition holds, or the PR/MR merged. |
| 1 | You must act: authentication failed, a check failed, conflicts, the PR/MR closed, or the host stayed unreachable. With `ready`, also a gate blocker or a new comment or review from someone else. |
| 2 | Bad arguments, an unknown PR/MR, or another watcher already holds this PR/MR. |
| 3 | The timeout elapsed. |

If authentication fails, check the host CLI's login and the watcher's sandbox permissions before restarting. The watcher stops immediately on a missing or rejected login.

Watch each PR/MR with this script only, one watcher at a time; it refuses a
second one. Start it again after each push, after you handle an exit 1, after
an exit 3, and after a resume. It remembers what it reported, so nothing that
arrived in between is lost. When an event needs no action, start it again
without posting or saying that you are still waiting. After two timeouts in a
row with the same `pending` item, stop waiting: find out why it does not
clear, and report it as a blocker.

## Act on events

- Act only on checks and comments newer than the latest push.
- Tell repository failures from infrastructure flakes. Rerun a failed job only
  when the task covers it; otherwise report the flake.
- Answer every finding you fix or decline with the `leaving-pr-mr-comments`
  skill, in its thread when it has one:
  - Prefix replies for fixed findings with `Fixed:`. Keep the reply short when
    the fix is straightforward, and add detail only when the fix was
    non-obvious or changed a different path.
  - Prefix replies for declined findings with `Won't fix:`, include evidence
    explaining why the case is outside scope or not reachable, and create
    follow-up work only for credible future needs.
  - Close the thread with the host's resolve action after the reply posts,
    where the host allows it (hosts have no separate "won't fix" state, so the
    `Won't fix:` prefix records the disposition). Then keep watching required
    checks and reviews.
- When the branch is behind or conflicts, rebase it onto its base branch as
  the `git-working-agreement` skill describes. Push with `--force-with-lease`,
  to this task's own branch only, when the task authorizes pushing.
- If an overlapping PR/MR makes this one obsolete, stop watching and ask the
  user before closing it.

### Triage findings before editing

Verify every finding against the source before changing code. A successful
reproduction shows behavior, not that the product should support the case.
Before editing, check four gates:

- **Scope:** Does this case belong to the PR/MR's goal and the application's
  intended responsibilities? Do not fix an observed hole the product does not
  intend to cover, even when it reproduces cleanly.
- **Reachability:** Which supported caller, entry point, or workload produces
  the input? For a security finding, can an actor in the threat model
  deliberately supply it? An unlikely accident can still be a realistic attack.
- **Impact:** Which requirement, guarantee, or security invariant fails? A
  severity label or synthetic reproduction alone does not justify a code change.
- **Proportionality:** Can a smaller fix, an upstream guarantee, or a
  documented scope boundary solve the problem with less complexity, runtime
  cost, or disruption to ordinary users? Prefer deleting or narrowing code over
  adding branches, guards, or extra compatibility.

Fix findings that pass all four gates and failures in the intended case, and
prove each fix before pushing. Decline findings that fail the gates, unneeded
tests, and out-of-scope edge cases with evidence explaining why they fall
outside scope.

### Reassess scope after two automated rounds

After two consecutive automated review rounds that required implementation
changes, pause before making another round of edits:

1. Compare the full diff against the PR/MR's original goal.
2. Check production diff growth separately from test growth.
3. Look for a shared cause behind repeated findings rather than patching each
   symptom separately.
4. Exercise an ordinary control case to confirm normal users still succeed.
5. Prefer removing an unnecessary responsibility over adding another exception.

This checkpoint reassesses scope; it is not a cap on fixes. Genuine, reachable
regressions still get fixed and verified.

*Example:* Round 1 fixes a reachable parser failure on supported tool output.
Round 2 adds another format heuristic after a bot flags a second variant. Round
3 raises both a synthetic malformed-input case and a real regression where
ordinary source code gets blocked. At the checkpoint, comparing the full diff
against the goal and running an ordinary source file exposes the over-broad
heuristic: remove the extra heuristic, decline the synthetic case with
`Won't fix:` and evidence that no supported caller produces it, and fix and
verify the regression on ordinary input.

## Stop

Stop when `wait` exits 0 for the condition you need, or when the calling
skill's gate passes. Merge only when the user explicitly asked for it. Report
the PR/MR link, the gate verdict, what you fixed, what you declined and why,
any credible follow-ups, and what still waits on others.
