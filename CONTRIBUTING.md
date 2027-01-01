# Contributing

Keep `skills/` as the installable source of truth for skills, and keep
`rules/agent-rules.md`, `src/agents/`, `hooks/`, `plugins/`, and
`mcp/catalog.json` as the canonical sources for portable agent configuration.

## Owned skills

Edit owned skills directly and keep their directory name equal to the `name`
field in `SKILL.md`. Add Codex presentation metadata in `agents/openai.yaml`.

## Mirrored skills

Do not edit mirrors directly. Update the pinned revision in `sources.json`, run
`npm run sync`, and review the generated content diff. Change a mirror to
`adapted` before making local modifications.

## Adapted skills

Edit adapted skills directly. The recorded revision is the latest upstream
version reviewed and incorporated, not a byte-for-byte claim. Explain the
portability difference in `notes`, add a user-visible `SOURCE.md`, and preserve
the upstream license notice. Add Codex presentation metadata and keep
manual-only invocation policy consistent with `disable-model-invocation`.

The names `agent-memory` and `nix-home-manager-expert` are reserved for
host-generated or repository-local configuration and must not be added to this
catalog.

## Portable agent configuration

Edit canonical sources under `rules/`, `src/agents/`, `hooks/`, `plugins/`, and
`mcp/catalog.json`, then regenerate `targets/` and
`.claude-plugin/marketplace.json` with `npm run targets`. Do not create a
top-level `agents/` directory because Claude Code auto-discovers `agents/` at
the plugin root.

## Validation

Run `npm test`, `npm run targets:check`, and `npm run sync:check` before
submitting changes.
