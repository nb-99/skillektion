# Review Rubric

Apply only the lanes relevant to the change.

## Correctness

### Completeness

- Does the change implement the requested behavior end to end?
- Are callers, migrations, configuration, errors, docs, and cleanup included?
- Does anything remain in a half-migrated or contradictory state?

### Behavior And Regressions

- Trace happy and failure paths, realistic edge cases and boundary values,
  retries, concurrency, and partial prior runs.
- Check for regressions in existing behavior, callers, contracts, and defaults.
- Show the reachable trigger path from an actual caller or entry point with
  plausible domain inputs for every claimed bug; skip contrived or
  out-of-domain inputs unless the specification, contract, or threat model
  explicitly covers them.
- Distinguish a root-cause fix from a guard that only hides the symptom.

### Tests And Verification

- Do tests cover behavior rather than implementation details, and prove the
  requested behavior?
- Does a bug fix reproduce the defect before proving the fix?
- Are integration boundaries and failure paths exercised?
- Treat weakened assertions, removed coverage, hard-coded behavior, or
  production changes justified only by tests as test gaming, not evidence of
  correctness.
- Verify actual artifacts instead of trusting summaries or proxy signals.

## Quality

### Code Quality And Best Practices

- Follow repository conventions and instructions.
- Flag non-idiomatic code or stack/framework anti-patterns that create concrete
  bugs, lifecycle or resource hazards, or maintenance friction compared to
  established repository patterns; do not request abstractions or design
  patterns without a concrete problem.
- Flag unclear names, hidden state, duplicated policy, and stale, irrelevant, or
  lengthy comments that structure or naming could replace.
- Prefer the smallest correct fix over speculative extensibility.

### Simplification

- Flag missed opportunities for simplicity: unnecessary control flow,
  indirection, configuration, or compatibility scaffolding that can be removed
  without losing behavior.
- Flag missed reuse where new code reimplements existing codebase utilities or
  duplicates logic that should be shared across real uses.
- Flag code made dead or unreachable by the change (unused helpers, imports,
  branches, or superseded paths).

### Cleanup

- Flag implementation shortcuts and workarounds (bypassed validation, brittle
  special cases, or quick patches) when a proper fix is warranted.
- Flag leftovers from earlier attempts, such as abandoned helpers, debug output,
  temporary scaffolding, or stray edits.

## Security

- Trace untrusted inputs across trust boundaries to sensitive sinks.
- Check authentication, authorization, permissions, secret exposure, injection
  (shell, SQL, HTML, and similar sinks), path handling, and
  time-of-check/time-of-use risks.
- Check destructive or irreversible paths for missing safeguards, validation, or
  confirmation boundaries.
- Report only security issues reachable across an actual trust boundary under
  the system's threat model, not generic possibilities or attacker assumptions
  outside that boundary.

## Design

### Architecture

- Does responsibility sit at the correct boundary and abstraction level?
- Does the change conform to the repository's established architectural patterns
  and layering, or clearly justify any intentional deviation?
- Do data structures match domain and access patterns?
- Do not penalize simple code for lacking an abstraction.

### Documentation

- Do instructions, examples, schemas, migration notes, and operational docs
  match the implemented behavior?
- Remove stale or redundant prose and preserve rationale the code cannot express.

## Performance

- Identify changed hot paths, algorithmic growth, needless work, repeated I/O,
  excessive allocations or retention, fan-out, and unbounded work.
- Exercise the changed behavior on realistic synthetic workloads and measure it
  where feasible. Use a traceable cost model only when measurement is unsafe or
  impractical, explain why, and report it as inferred rather than measured.
- Vary input scale, shape, and workload distribution to reflect real usage
  rather than only minimal or uniform happy-path cases.
- Observe behavior across the lifecycle phases relevant to the change
  (initialization or cold start, active or overlapping in-flight work, steady
  state, and teardown or cleanup, including cancellation and error paths), not
  only before and after completion.
- Measure both execution time and relevant resource consumption or retention
  (such as live and peak memory, allocations, handles, connections, or I/O),
  and verify that the measured operation produced the expected output rather
  than timing a no-op, fallback, or error path.
