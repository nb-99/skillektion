# Source

This skill combines the existing Skillektion consumer's `code-review-agent`
contract with the panel, rubric, and lead-judgment structure from
`pstack/skills/interrogate` in
[`cursor/plugins`](https://github.com/cursor/plugins) at commit
`5866df557357d005b3c0c9d3da0d9e739b4bdde3`.

It removes Cursor task configuration, fixed model lists, model-configuration
repair, and consensus-as-proof, and keeps the panel structure instead of the
upstream rewrite that routes reviewers through the pstack arena skill. At
revision `5866df5` it adopts upstream's run-proven finding standard — a finding
survives only when a rerun proves it, and reviewers report the exact command
and output — plus the intent restatement from upstream's
`in-your-own-words` skill, inlined. It intentionally occupies the portable
`code-review` name instead of mirroring Matt Pocock's different two-axis review
workflow. Unlike upstream, it is model-invocable, so that other skills such as
`council` and `drive-to-ready` can load it, and it scopes the reviewer edit
prohibition to repository files while explicitly permitting throwaway
reproduction scripts in a temporary scratch directory and temporary tool
environments such as `nix-shell -p`. Reviewers remove their scratch directory
before reporting and provide a self-contained command the lead can rerun in a
fresh directory. Reviewer briefs stay neutral and factual (excluding author
rationale, steering, and `lead-judgment.md`), ask reviewers to exercise changed
behavior with realistic entry points and workloads where feasible, separate
exercised/measured results from inferred estimates and untested gaps, and return
a separate lane readiness score with what evidence would change it.
Reproductions must use realistic entry points and plausible domain inputs rather
than contrived or out-of-domain values. The skill organizes the rubric into five
review lanes (`correctness`, `quality`, `security`, `design`, `performance`),
covering regressions, bounded idiomatic patterns, missed simplification, reuse,
dead code, implementation shortcuts, leftovers from earlier attempts,
destructive paths, architectural pattern conformance, and lifecycle-wide
performance measurement across representative workloads. Licensed under the MIT
terms in `LICENSE.upstream`.
