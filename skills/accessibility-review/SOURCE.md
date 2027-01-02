# Source

This skill adapts `design/skills/accessibility-review` from
[`anthropics/knowledge-work-plugins`](https://github.com/anthropics/knowledge-work-plugins)
at commit `cda82fc853026cda5cfac488ea6d931cf5c89859`.

It keeps upstream's WCAG 2.1 AA quick reference, common issues checklist,
testing approach, and structured audit report template.

It changes the following:

- Removes the Cowork `CONNECTORS.md` relative link, Claude slash-command usage
  syntax (`argument-hint`, `$ARGUMENTS`, `@$1`), and `~~design tool` /
  `~~project tracker` connector placeholders.
- Replaces connector placeholders with tool-agnostic guidance for inspecting
  local code, rendered pages, or connected design tools, and filing tickets only
  when requested.
- Labels SC 2.5.5 (44x44 CSS px touch targets) as WCAG 2.1 AAA (recommended)
  rather than AA.

Licensed under the Apache-2.0 terms in `LICENSE.upstream`.
