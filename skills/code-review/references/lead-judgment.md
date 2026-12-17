# Lead Judgment

Filter reviewer output instead of concatenating it.

- Reviewers tend to inflate nits when no defect is present. A review containing
  only preferences can correctly conclude that the change is sound.
- A failure is actionable only when a realistic caller, entry point, or
  workload can trigger it with plausible domain inputs. Trace the path, and
  dismiss synthetic reproductions that bypass callers or rely on extreme,
  out-of-domain values unless the contract or threat model explicitly covers
  them.
- Extraction, interfaces, or abstractions need a second real use or a concrete
  problem. Different taste is not a defect.
- A finding may reveal that the reviewer missed repository context. Check the
  surrounding code and instructions before accepting it.
- Scrutinize correctness and security findings even when only one reviewer
  raises them.
- Independent agreement raises priority, but correlated reviewers can agree and
  still be wrong.
- Separate measured evidence from inferred estimates and lane scores. Treat
  unmeasured inferences as observations or residual risk unless verified; use a
  low lane score and its missing-evidence note to inspect untested paths, never
  as a finding or merge gate on its own.
- Show dismissed findings with reasons. Visible filtering builds trust and lets
  the user challenge the decision.
