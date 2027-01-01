# Source

This skill adapts `data/skills/explore-data` from
[`anthropics/knowledge-work-plugins`](https://github.com/anthropics/knowledge-work-plugins)
at commit `cda82fc853026cda5cfac488ea6d931cf5c89859`.

It keeps upstream's profiling workflow, quality assessment framework, pattern
discovery techniques, and schema documentation templates.

It changes the following:

- Removes the Cowork `CONNECTORS.md` relative link and the Claude slash-command
  usage wrapper (`argument-hint`, `# /explore-data` heading, and `## Usage`
  block).
- Generalizes warehouse-only phrasing so it applies equally to local files and
  any connected database.

Licensed under the Apache-2.0 terms in `LICENSE.upstream`.
