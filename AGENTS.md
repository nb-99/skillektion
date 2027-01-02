# AGENTS.md

Skillektion publishes a curated catalog of portable agent skills alongside
portable shared rules, subagents, hooks, OpenCode plugins, and public MCP
server definitions.

## Contract

- `skills/<name>/` is the exact independently installable skill artifact.
- `sources.json` records whether each skill is `owned`, `mirror`, or `adapted`.
- Edit owned and adapted skills directly. Refresh mirrors only through
  `npm run sync`.
- Preserve complete skill directories, including scripts and references.
- Keep third-party attribution in `LICENSE.upstream`, outside `SKILL.md`, and
  document every adapted skill's changes in `SOURCE.md`.
- Give owned and adapted skills Codex presentation metadata. Encode manual-only
  invocation in both `disable-model-invocation` and `agents/openai.yaml`.
- Do not add the reserved `agent-memory` or `nix-home-manager-expert` names.
- Treat `rules/agent-rules.md`, `src/agents/`, `hooks/`, `plugins/`, and
  `mcp/catalog.json` as canonical sources. Do not place an `agents/` directory
  at the repository root (Claude Code auto-scans `agents/` at the plugin root).
  Regenerate `targets/` and `.claude-plugin/marketplace.json` with
  `npm run targets` instead of editing generated files by hand.
- Keep this repository public and host-neutral. Do not add private URLs,
  internal names, personal vault paths, or secrets.

## Validation

Run `npm test`, `npm run targets:check`, and `npm run sync:check`. The last
command requires network access to verify mirrors against their pinned upstream
commits.

See `CONTRIBUTING.md` for the update workflow.
