---
name: code-review
description: Review a finished change with independent reviewers and verified findings. Use when asked to review a branch, pull or merge request, commit range, staged changes, or worktree.
---

# Code Review

Run independent adversarial reviews, then apply pragmatic lead judgment. Report
findings before summary. Review only; the user or a calling skill decides which
findings to fix.

Read [rubric.md](references/rubric.md) before dispatching reviewers and
[lead-judgment.md](references/lead-judgment.md) before synthesis.

## 1. Establish Scope And Intent

Determine the fixed comparison point: commit, merge base, branch, pull request,
staged changes, or explicit files. Read the diff, commits, repository
instructions, relevant surrounding code, and the originating specification or
issue when available.

Restate the intended outcome in your own words: the user's goal and the
problem the change solves. Derive the intent from the request, diff, commits,
and linked context. When that evidence contradicts the request, show the
conflict. Ask only when none of them establishes the intent.

## 2. Select Review Lanes

Use every relevant lane from [rubric.md](references/rubric.md):

- **correctness:** completeness, edge cases, regressions, and tests and
  verification;
- **quality:** code and configuration quality, bounded idiomatic patterns,
  simplification, reuse, dead code, shortcuts, and leftovers;
- **security:** trust boundaries, permissions, secrets, injection, and
  destructive or irreversible paths;
- **design:** architecture, pattern conformance, data structures, and
  documentation;
- **performance:** hot paths, scaling, and needless work.

Skip an irrelevant lane only with a short reason. Architecture-quality
judgments about the whole subsystem, beyond what the diff shows, belong to the
`architecture-review` skill. For substantial changes, dispatch one independent
reviewer per relevant lane in parallel when the client supports it. Otherwise
perform separate sequential passes with fresh attention. Keep reviewer prompts
neutral and factual: pass only the scope, user intent or spec, diff, repository
rules, raw check commands and outputs, assigned lane, and rubric. Omit the
author's design rationale, excuses, reassurances, or steering about where bugs
are or are not, and do not pass `lead-judgment.md` to reviewers.

Reviewer prompts must state the objective, boundaries, allowed checks, and
expected report. Instruct each reviewer to review only its assigned lane and to
exercise the changed behavior through a realistic caller, entry point, or
operational input with bounded, read-only checks where feasible, rather than
stopping after reading the diff. When a check would be unsafe, destructive, or
impractical (for example, documentation-only diffs or unavailable external
systems), reviewers may skip it and explain why. Keep tracked and untracked
repository files unchanged. Reviewers may inspect code and run check-only
commands, including in temporary tool environments such as `nix-shell -p`. For
throwaway scripts and fixtures, create a private scratch directory (for example,
under `$TMPDIR/opencode/`). Remove that directory before submitting the report.
Checks must leave the repository and external systems unchanged.

Apply the run-proven standard: a finding survives only when a run backs it.
Require every claimed failure to be practically reachable through a realistic
caller, entry point, or operational input within the system's domain. When
writing a reproduction, drive a realistic entry point with plausible domain
inputs rather than calling an internal helper directly or feeding contrived,
out-of-domain values that real workloads will not produce (unless the
specification, public contract, or threat model explicitly covers them). Focus
effort on realistic workloads and domain inputs.

Every reviewer report must separate three sections regardless of whether it
raises findings: what it **exercised and measured**, what it **inferred**
without a run, and what remains **untested** (with the reason). Each reviewer
also returns a **lane readiness score out of 10** and states **what evidence
would change it**; keep this score separate from verified findings so it serves
as a calibration signal for untested risk rather than a finding or verdict. No
findings is a valid result.

For each finding, report the exact, self-contained command you ran, its output,
and the expected output. If the command needs scratch files, include the setup
in the command so each run recreates its scripts and fixtures in a fresh
directory. Report findings without a run (style, naming, structure, inferred
cost risks, and issues that need a future change to matter) as lead-judgment
observations. Reviewers must return findings with severity, location, reachable
impact, evidence, the proving command with actual and expected output, and a
minimal fix direction. Use **high** for release-blocking or materially unsafe
behavior, **medium** for reachable defects or significant missing requirements,
and **low** for bounded risks or maintainability problems with concrete impact.

## 3. Verify Findings

After every reviewer returns:

1. Merge duplicate findings and record which independent passes raised them.
2. Rerun each finding's proving command, or the cheapest equivalent that does
   not mutate the repository or external systems. For a scratch reproduction,
   use your own fresh scratch directory and clean it up afterward. The reviewer
   has removed theirs; a missing path from that run is not evidence for or
   against the finding. Keep a finding only when the output shows a practically
   reachable failure that breaks the stated intent. Drop the rest and record the
   count and reason per reviewer. Merge findings that share a root cause.
3. For findings that cannot carry a run, trace high-impact correctness and
   security claims through actual callers, boundaries, and runtime paths
   before promoting them above observation status.
4. Reject hypothetical states prevented by validation or types, and dismiss
   contrived or out-of-domain reproductions (for example, extreme values or
   synthetic helper calls that no realistic caller or workload produces) unless
   the specification, contract, or threat model explicitly covers them.
5. Reject preference-only rewrites without concrete impact.
6. Check repository conventions and known constraints before judging a pattern.
7. Keep lane readiness scores and inferred-only claims separate from verified
   findings. Use a low score and what evidence would change it to check for
   untested risk, never as a defect or automatic blocker.
8. Treat agreement as a signal, never proof.

## 4. Lead Verdict

Classify verified findings:

- **Act on:** concrete defect or material missing requirement.
- **Consider:** real concern whose priority or trade-off is uncertain.
- **Noted:** valid low-priority observation or residual risk.
- **Dismissed:** incorrect, unreachable, duplicate, missing context, or mere
  preference. Give the reason so the user can override the judgment.

Keep **Act on** focused. If it contains many items, check whether findings are
symptoms of one root cause or whether low-value issues escaped filtering.

## Output

1. Findings first, ordered by severity, with `file:line` references, the
   proving command, and its output.
2. Lead observations: findings without a run, stated as judgment calls.
3. Dropped findings, with the count and reason per reviewer pass.
4. Open questions or assumptions.
5. Testing gaps and residual risks, summarizing what remained untested and what
   evidence reviewers said would raise confidence (keeping any lane readiness
   scores separate from verdicts).
6. Brief change summary only after findings.
7. A compact agreement map showing corroborated and disputed findings when
   multiple passes ran.

If there are no actionable findings, say so explicitly and still state residual
test risk or unverified assumptions. The review is complete when every relevant
lane has a recorded result and every reported finding has been verified against
the repository context.
