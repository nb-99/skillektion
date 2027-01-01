# Skillektion

A curated collection of portable agent skills, shared rules, subagents, hooks,
OpenCode plugins, and public MCP server definitions. `skills/` always contains
the exact files users install.

## Install

Install one skill with GitHub CLI 2.91 or newer:

```sh
gh skill install nb-99/skillektion grilling --scope user --agent opencode
```

Install the entire collection:

```sh
gh skill install nb-99/skillektion --all --scope user --agent opencode
```

`gh skill` is currently in public preview. As a fallback, use the Skills CLI:

```sh
npx skills add nb-99/skillektion
```

Both installers support selecting skills and target agents. Pin a published
Skillektion release with `--pin <tag>` when reproducibility matters.

### Claude Code Marketplace

Skillektion publishes `.claude-plugin/marketplace.json`, bundling the `skills/`
catalog, the shared subagents (`advisor`, `code-review-agent`, `orchestrator`,
`scout-agent`), and the Bash `command-policy` hook:

```
/plugin marketplace add nb-99/skillektion
/plugin install skillektion@skillektion
```

## Portable Agent Setup

Beyond `skills/`, Skillektion maintains canonical portable configuration and
generates client target files under `targets/`:

- `rules/agent-rules.md` — shared engineering, writing, and delegation rules.
- `src/agents/` — canonical definitions for `advisor`, `code-review-agent`,
  `council-member`, `orchestrator`, and `scout-agent`.
- `hooks/` — `command-policy.mjs` (best-effort credential-printing PreToolUse
  guardrail for Claude Code and Copilot; not a sandbox), `scout-gh-guard.mjs`
  (read-only `gh` guard for `scout-agent`), and `agent-memory-guard.sh`
  (vault-boundary hook; requires `jq` and GNU coreutils `realpath -m/-ms` or
  `grealpath`, and fails closed if either is missing).
- `plugins/opencode/` — OpenCode V2 plugins (`rtk.ts` and `gradle-daemon.ts`).
  Note: `rtk.ts` rewrites commands before OpenCode evaluates permissions, so
  include `rtk <cmd>` patterns in shell allow/deny rules when `rtk` is enabled.
- `mcp/catalog.json` — public MCP catalog (`context7`, `gh_grep`,
  `superlogical`, `terraform`).
- `targets/{claude-code,copilot,opencode}/` and `.claude-plugin/marketplace.json`
  — generated client files kept in sync by `npm run targets`.

### Using generated `targets/` without Nix

- **Claude Code**: install the marketplace plugin above for `skills/`, the four
  subagents, and the Bash `command-policy` hook; merge
  `targets/claude-code/mcp.json` into your MCP config if you want the public
  MCP servers (`context7` needs `CONTEXT7_API_KEY`, `terraform` needs Docker).
- **Copilot CLI / VS Code**: copy
  `targets/copilot/instructions/shared-rules.instructions.md` and
  `targets/copilot/agents/*.agent.md` into `${COPILOT_HOME:-$HOME/.copilot}/`,
  copy `hooks/command-policy.mjs` and `targets/copilot/hooks/command-policy.json`
  into `${COPILOT_HOME:-$HOME/.copilot}/hooks/`, and merge
  `targets/copilot/mcp-config.json`.
- **OpenCode V2**: copy `targets/opencode/AGENTS.md` to your OpenCode rules
  path, and merge `targets/opencode/agents.json` (`agents`) and
  `targets/opencode/mcp.json` (`mcp.servers`) into your OpenCode settings.

## Nix

Consume Skillektion as a non-flake input:

```nix
inputs.skillektion = {
  url = "github:nb-99/skillektion";
  flake = false;
};
```

Client adapters can enumerate `${inputs.skillektion}/skills` and import the
composable helpers in `nix/`:

- `nix/agents.nix` — `let agents = import "${skillektion}/nix/agents.nix" { inherit lib; };`
  exposes `agents.opencode { models, permissions, extraPermissions, descriptions, scratch }`,
  `agents.copilot { pkgs, models, descriptions }`, and
  `agents.claudeCode { pkgs, models, efforts, descriptions, mcpPrefix, scoutGhGuard }`.
- `nix/mcp.nix` — `let mcp = import "${skillektion}/nix/mcp.nix";` exposes
  `mcp.publicServers { lib, pkgs, context7ApiKeyFile, context7Package }`
  (`context7ApiKeyFile` must be a runtime string path, never a Nix path
  literal), plus `mcp.toOpencodeServers { lib, servers }` and
  `mcp.toCopilotServers { lib, servers }` (both expect Home Manager's `lib` for
  `lib.hm.mcp`).
- `nix/opencode-plugins.nix` — `import "${skillektion}/nix/opencode-plugins.nix" { inherit lib pkgs; enableRtk = true; enableGradleDaemon = true; }`
  returns `{ packages, plugins }`.
- `nix/agent-memory-guard.nix` — `import "${skillektion}/nix/agent-memory-guard.nix" { inherit lib pkgs agentMemoryRoot agentVaultRoot; }`
  wraps `hooks/agent-memory-guard.sh` with GNU coreutils and `jq`.
- `nix/pr-mr-watch.nix` — `pkgs.callPackage "${skillektion}/nix/pr-mr-watch.nix" { }`
  packages the `watch-pr-mr` helper script.

## Catalog

Every directory under `skills/` is independently installable and follows the
[Agent Skills specification](https://agentskills.io/specification).

`sources.json` records how each skill is maintained:

- `owned`: authored and maintained in this repository.
- `mirror`: copied unchanged from a pinned upstream commit by `npm run sync`.
- `adapted`: maintained directly here after reviewing the recorded upstream
  revision. Local changes are visible in Git history.

Third-party license notices are copied into each mirrored or adapted skill so
they accompany selective installations. Attribution and update metadata stay
outside `SKILL.md` and do not consume the agent's normal skill context.
The root MIT license applies to Skillektion's original content; redistributed
skills remain covered by their accompanying `LICENSE.upstream` notices.

Mirrors retain upstream client-specific metadata such as
`disable-model-invocation`. Clients that do not support a field may ignore it,
so explicitly invoked workflow skills can be more discoverable there than in
their original client. Owned and adapted skills add Codex presentation
metadata in `agents/openai.yaml`; manual-only skills also encode matching
invocation policy for Codex and clients that honor
`disable-model-invocation`. Adapted skills document their changes in
`SOURCE.md`.

## Maintenance

Validate the catalog and generated targets:

```sh
npm test
npm run targets:check
```

Regenerate `targets/` and `.claude-plugin/marketplace.json` after editing
canonical sources under `rules/`, `src/agents/`, `hooks/`, or `mcp/`:

```sh
npm run targets
```

Refresh all mirrors from their pinned revisions:

```sh
npm run sync
```

Verify that mirrors match their pinned revisions and adapted skills retain
their recorded upstream license and source path:

```sh
npm run sync:check
```

To update a mirror, change its `revision`, run `npm run sync`, and review the
resulting diff. To update an adapted skill, compare it with the newer upstream
revision, incorporate the relevant changes directly, and then update the
recorded revision.

Check tracked upstream skill directories and licenses against their repository's
default branch:

```sh
npm run upstream:diff
```

The checker writes changed-source patches to `scratch/upstream-diffs/`. For
adaptations derived from additional upstream directories, review those paths
separately as documented in the skill's `SOURCE.md`.
