# Wraps hooks/agent-memory-guard.sh with GNU coreutils (for `realpath -m/-ms`)
# and jq, exporting the vault and agent-memory roots for Copilot and Claude Code.
{
  lib,
  pkgs,
  agentMemoryRoot,
  agentVaultRoot,
  vaultName ? lib.toLower (baseNameOf agentVaultRoot),
}:

pkgs.writeShellApplication {
  name = "agent-memory-guard";
  runtimeInputs = [
    pkgs.coreutils
    pkgs.jq
  ];
  runtimeEnv = {
    AGENT_MEMORY_ROOT = agentMemoryRoot;
    AGENT_VAULT_ROOT = agentVaultRoot;
    VAULT_NAME = vaultName;
  };
  text = builtins.readFile ../hooks/agent-memory-guard.sh;
}
