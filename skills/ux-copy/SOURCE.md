# Source

This skill adapts `design/skills/ux-copy` from
[`anthropics/knowledge-work-plugins`](https://github.com/anthropics/knowledge-work-plugins)
at commit `cda82fc853026cda5cfac488ea6d931cf5c89859`.

It keeps upstream's UX copy principles, interface copy patterns, voice-and-tone
guidance, and structured output format.

It changes the following:

- Removes the Cowork `CONNECTORS.md` relative link, Claude slash-command usage
  syntax (`argument-hint`, `$ARGUMENTS`, `# /ux-copy` heading, and `## Usage`
  block), and `~~knowledge base` / `~~design tool` connector placeholders.
- Replaces connector placeholders with tool-agnostic guidance to check existing
  repository strings, i18n files, glossaries, or connected design tools for
  consistency.

Licensed under the Apache-2.0 terms in `LICENSE.upstream`.
