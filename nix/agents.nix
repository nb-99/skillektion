# Renders the canonical src/agents/ catalog for OpenCode, Copilot, and Claude Code
# with consumer-supplied models, permissions, and optional scout-agent gh guard.
{ lib }:

let
  catalog = builtins.fromJSON (builtins.readFile ../src/agents/catalog.json);
  ghCliGuide = lib.strings.trim (builtins.readFile ../src/agents/scout-agent-gh.md);

  collapseBlankLines =
    s:
    if lib.hasInfix "\n\n\n" s then
      collapseBlankLines (builtins.replaceStrings [ "\n\n\n" ] [ "\n\n" ] s)
    else
      s;

  renderPrompt =
    {
      promptFile,
      scratch ? null,
      delegation ? null,
      includeGhCliGuide ? false,
    }:
    let
      raw = builtins.readFile (../src/agents + "/${promptFile}");
      withScratch =
        if lib.hasInfix "{{scratch}}" raw then
          assert lib.assertMsg (scratch != null) "${promptFile} requires a scratch instruction";
          builtins.replaceStrings [ "{{scratch}}" ] [ scratch ] raw
        else
          raw;
      withDelegation =
        if lib.hasInfix "{{delegation}}" withScratch then
          builtins.replaceStrings
            [ "{{delegation}}" ]
            [
              (if delegation != null then "\n${delegation}\n" else "")
            ]
            withScratch
        else
          withScratch;
      withGh =
        if lib.hasInfix "{{gh_cli_guide}}" withDelegation then
          builtins.replaceStrings
            [ "{{gh_cli_guide}}" ]
            [
              (if includeGhCliGuide then "\n${ghCliGuide}\n" else "")
            ]
            withDelegation
        else
          withDelegation;
    in
    lib.strings.trim (collapseBlankLines withGh);

  resolveDescription =
    agent: cfg: override:
    if override != null then
      override
    else
      cfg.description or (
        if cfg ? descriptionSuffix then
          "${agent.description} ${cfg.descriptionSuffix}"
        else
          agent.description
      );
in
{
  inherit catalog;

  # Returns OpenCode V2 `settings.agents` entries for all cataloged OpenCode
  # roles (`advisor`, `code-review-agent`, `council-member`, `orchestrator`,
  # `scout-agent`). Baseline read-only permissions from src/agents/catalog.json
  # apply by default; `permissions.<name>` replaces them and
  # `extraPermissions.<name>` appends host-specific rules.
  opencode =
    {
      models ? { },
      permissions ? { },
      extraPermissions ? { },
      descriptions ? { },
      scratch ? { },
    }:
    let
      opencodeAgents = lib.filterAttrs (_: a: a.clients ? opencode) catalog.agents;
    in
    lib.mapAttrs (
      name: agent:
      let
        cfg = agent.clients.opencode;
        model = models.${name} or null;
        basePerms = permissions.${name} or (cfg.permissions or [ ]);
        perms = basePerms ++ (extraPermissions.${name} or [ ]);
        desc = resolveDescription agent cfg (descriptions.${name} or null);
      in
      {
        inherit (cfg) mode;
        description = desc;
        system = renderPrompt {
          promptFile = agent.prompt;
          scratch = scratch.${name} or (cfg.scratch or null);
          delegation = cfg.delegation or null;
          includeGhCliGuide = cfg.includeGhCliGuide or false;
        };
      }
      // lib.optionalAttrs (model != null) { inherit model; }
      // lib.optionalAttrs (perms != [ ]) { permissions = perms; }
    ) opencodeAgents;

  # Returns `{ <name> = <derivation>; }` of Copilot `.agent.md` files.
  copilot =
    {
      pkgs,
      models ? { },
      descriptions ? { },
    }:
    let
      copilotAgents = lib.filterAttrs (_: a: a.clients ? copilot) catalog.agents;
    in
    lib.mapAttrs (
      name: agent:
      let
        cfg = agent.clients.copilot;
        model = models.${name} or null;
        desc = resolveDescription agent cfg (descriptions.${name} or null);
        toolsYaml =
          if builtins.length cfg.tools <= 6 then
            "tools: [${lib.concatMapStringsSep ", " builtins.toJSON cfg.tools}]"
          else
            "tools:\n" + lib.concatMapStringsSep "\n" (t: "  - ${builtins.toJSON t}") cfg.tools;
        body = renderPrompt {
          promptFile = agent.prompt;
          scratch = cfg.scratch or null;
          delegation = cfg.delegation or null;
          includeGhCliGuide = false;
        };
        frontmatter = lib.concatStringsSep "\n" (
          [
            "---"
            "name: ${builtins.toJSON name}"
            "description: ${builtins.toJSON desc}"
            toolsYaml
          ]
          ++ lib.optional (model != null) "model: ${builtins.toJSON model}"
          ++ lib.optional (cfg.userInvocable or false) "user-invocable: true"
          ++ lib.optional (cfg.disableModelInvocation or false) "disable-model-invocation: true"
          ++ [ "---" ]
        );
      in
      pkgs.writeText "${name}.agent.md" "${frontmatter}\n\n${body}\n"
    ) copilotAgents;

  # Returns `{ <name> = <derivation>; }` of Claude Code `.md` agent files.
  # When `scoutGhGuard` is provided, `scout-agent` gains `Bash` guarded by a
  # fail-closed PreToolUse hook running `scoutGhGuard` plus the read-only `gh`
  # prompt section.
  claudeCode =
    {
      pkgs,
      models ? { },
      efforts ? { },
      descriptions ? { },
      mcpPrefix ? "mcp__plugin_hm_",
      scoutGhGuard ? null,
    }:
    let
      claudeAgents = lib.filterAttrs (_: a: a.clients ? claudeCode) catalog.agents;
    in
    lib.mapAttrs (
      name: agent:
      let
        cfg = agent.clients.claudeCode;
        model = models.${name} or (cfg.defaultModel or null);
        effort = efforts.${name} or (cfg.effort or null);
        withGhGuard = name == "scout-agent" && scoutGhGuard != null;
        desc = resolveDescription agent cfg (descriptions.${name} or null);
        baseTools = cfg.tools or null;
        toolsList =
          if baseTools == null then
            null
          else
            (if withGhGuard then baseTools ++ [ "Bash" ] else baseTools)
            ++ map (s: "${mcpPrefix}${s}__*") (cfg.mcpServers or [ ]);
        body = renderPrompt {
          promptFile = agent.prompt;
          scratch = cfg.scratch or null;
          delegation = cfg.delegation or null;
          includeGhCliGuide = withGhGuard;
        };
        hooksBlock = lib.optional withGhGuard (
          lib.concatStringsSep "\n" [
            "hooks:"
            "  PreToolUse:"
            "    - matcher: \"Bash\""
            "      hooks:"
            "        - type: command"
            "          command: ${builtins.toJSON scoutGhGuard}"
            "          timeout: 5"
            "          onFailure: block"
          ]
        );
        frontmatter = lib.concatStringsSep "\n" (
          [
            "---"
            "name: ${name}"
            "description: ${builtins.toJSON desc}"
          ]
          ++ lib.optional (toolsList != null) "tools: ${lib.concatStringsSep ", " toolsList}"
          ++ lib.optional (
            cfg ? disallowedTools
          ) "disallowedTools: ${lib.concatStringsSep ", " cfg.disallowedTools}"
          ++ lib.optional (model != null) "model: ${model}"
          ++ lib.optional (effort != null) "effort: ${effort}"
          ++ hooksBlock
          ++ [ "---" ]
        );
      in
      pkgs.writeText "${name}.md" "${frontmatter}\n\n${body}\n"
    ) claudeAgents;
}
