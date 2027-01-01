#!/usr/bin/env bash
# PreToolUse hook for Copilot and Claude Code that limits agents to the
# agent-memory subdirectory of an Obsidian vault.
#
# Runtime requirements:
#   - jq
#   - GNU coreutils `realpath` (or Homebrew `grealpath`) supporting `-m` and `-ms`
#   If either dependency is missing, this hook fails closed (denies or exits 2).
#   Nix users can consume `nix/agent-memory-guard.nix`, which bundles both.
#
# Required environment variables:
#   AGENT_MEMORY_ROOT - absolute path to the allowed agent-memory directory
#   AGENT_VAULT_ROOT  - absolute path to the enclosing vault directory
# Optional environment variables:
#   VAULT_NAME        - lowercased vault directory name (defaults to basename of AGENT_VAULT_ROOT)
#
# Copilot's preToolUse sends camelCase fields (toolName, toolArgs) and reads a
# top-level decision. Claude Code and VS Code's Local harness send snake_case
# fields (tool_name, tool_input) and read hookSpecificOutput.
#
# --sandboxed-bash: Claude Code's sandbox enforces the vault boundary for Bash
# calls that run inside it, which is also how Claude Code searches on macOS.

set -euo pipefail

: "${AGENT_MEMORY_ROOT:?AGENT_MEMORY_ROOT must be set}"
: "${AGENT_VAULT_ROOT:?AGENT_VAULT_ROOT must be set}"
VAULT_NAME="${VAULT_NAME:-$(basename -- "$AGENT_VAULT_ROOT" | tr '[:upper:]' '[:lower:]')}"

sandboxed_bash=false
[[ "${1:-}" == "--sandboxed-bash" ]] && sandboxed_bash=true

if ! command -v jq >/dev/null 2>&1; then
  echo "agent-memory-guard requires jq on PATH" >&2
  exit 2
fi

raw_input=$(cat)
copilot_format=$(jq 'has("toolName")' <<< "$raw_input")

decide() {
  if [[ "$copilot_format" == "true" ]]; then
    jq -cn --arg decision "$1" --arg reason "$2" \
      '{permissionDecision:$decision,permissionDecisionReason:$reason}'
  else
    jq -cn --arg decision "$1" --arg reason "$2" \
      '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:$decision,permissionDecisionReason:$reason}}'
  fi
  exit 0
}

deny() {
  decide deny "$1"
}

ask() {
  decide ask "$1"
}

continue_hook() {
  if [[ "$copilot_format" == "true" ]]; then
    echo '{}'
  else
    jq -cn '{continue:true}'
  fi
  exit 0
}

# Require GNU realpath (-m and -ms); fall back to Homebrew grealpath, and fail
# closed if neither is available.
REALPATH=""
if command -v realpath >/dev/null 2>&1 && realpath -m -- / >/dev/null 2>&1 && realpath -ms -- / >/dev/null 2>&1; then
  REALPATH="realpath"
elif command -v grealpath >/dev/null 2>&1 && grealpath -m -- / >/dev/null 2>&1 && grealpath -ms -- / >/dev/null 2>&1; then
  REALPATH="grealpath"
else
  deny "agent-memory-guard requires GNU realpath (-m/-ms); install GNU coreutils or use nix/agent-memory-guard.nix."
fi

# On macOS (case-insensitive APFS/HFS+ by default), normalize paths to lowercase
# before prefix comparison so case variants cannot bypass vault checks.
case_insensitive=false
if [[ "$(uname -s)" == "Darwin" ]]; then
  case_insensitive=true
fi

normalize_cmp() {
  if $case_insensitive; then
    printf '%s' "$1" | tr '[:upper:]' '[:lower:]'
  else
    printf '%s' "$1"
  fi
}

path_is_within() {
  local target root
  target=$(normalize_cmp "$1")
  root=$(normalize_cmp "$2")
  [[ "$target" == "$root" || "$target" == "$root/"* ]]
}

# toolArgs can arrive as a JSON-encoded string.
input=$(jq -c '
  if has("toolName") then
    {tool_name: .toolName, cwd: .cwd,
     tool_input: (.toolArgs | if type == "string" then (try fromjson catch .) else . end)}
  else . end
' <<< "$raw_input")
tool_name=$(jq -r '.tool_name // ""' <<< "$input")

case "$tool_name" in
  run_in_terminal|runTerminalCommand|Bash|bash|Monitor|PowerShell)
    if $sandboxed_bash && [[ "$tool_name" == "Bash" ]] \
      && [[ $(jq '.tool_input.dangerouslyDisableSandbox // false' <<< "$input") != "true" ]]; then
      continue_hook
    fi
    command_lower=$(jq -r '.tool_input.command // "" | ascii_downcase' <<< "$input")
    if [[ "$command_lower" == *"$VAULT_NAME"* || "$command_lower" == *"obsidian"* ]]; then
      deny "Terminal access to the Obsidian vault is blocked; use scoped file tools under agent-memory."
    fi
    continue_hook
    ;;
esac

cwd=$(jq -r '.cwd // "."' <<< "$input")

# A search rooted above the vault would read it too. Claude Code's Glob
# accepts an absolute pattern, so its literal prefix counts as a root as well.
# Copilot's grep and glob take one or more roots in paths.
if [[ "$tool_name" == "Grep" || "$tool_name" == "Glob" || "$tool_name" == "grep" || "$tool_name" == "glob" ]]; then
  while IFS= read -r root; do
    [[ "$root" == /* ]] || root="$cwd/$root"
    resolved=$("$REALPATH" -m -- "$root" 2>/dev/null || true)
    path_is_within "$resolved" "$AGENT_MEMORY_ROOT" && continue
    if path_is_within "$AGENT_VAULT_ROOT" "$resolved"; then
      deny "This search would include the Obsidian vault; search inside $AGENT_MEMORY_ROOT or a directory outside the vault."
    fi
  done < <(jq -r --arg cwd "$cwd" '
    .tool_input
    | ([.path, .paths] | flatten | map(select(type == "string"))) as $roots
    | (if $roots == [] then $cwd else $roots[] end),
      (.pattern // "" | select(startswith("/")) | sub("[*?\\[{].*$"; "") | sub("/[^/]*$"; "") | if . == "" then "/" else . end)
  ' <<< "$input")
fi
# The scratch root follows the TMPDIR Copilot runs with; resolving it also
# turns macOS's /var/folders into the /private/var spelling realpath yields.
scratch_root=$("$REALPATH" -m -- "${TMPDIR:-/tmp}/agent-scratch")
write_tool=false
case "$tool_name" in
  create_file|replace_string_in_file|multi_replace_string_in_file|insert_edit_into_file|edit_notebook_file|create_directory|create|edit|apply_patch)
    write_tool=true
    ;;
esac
targets_memory=false
has_target=false
all_scratch=true
while IFS= read -r value; do
  candidate="$value"
  [[ "$candidate" == /* ]] || candidate="$cwd/$candidate"
  lexical=$("$REALPATH" -ms -- "$candidate" 2>/dev/null || true)
  resolved=$("$REALPATH" -m -- "$candidate" 2>/dev/null || true)
  lexical_in_memory=false
  path_is_within "$lexical" "$AGENT_MEMORY_ROOT" && lexical_in_memory=true
  resolved_in_memory=false
  path_is_within "$resolved" "$AGENT_MEMORY_ROOT" && resolved_in_memory=true
  $resolved_in_memory && targets_memory=true
  has_target=true
  resolved_in_scratch=false
  path_is_within "$resolved" "$scratch_root" && [[ "$(normalize_cmp "$resolved")" != "$(normalize_cmp "$scratch_root")" ]] && resolved_in_scratch=true
  $resolved_in_scratch || all_scratch=false
  resolved_in_vault=false
  path_is_within "$resolved" "$AGENT_VAULT_ROOT" && resolved_in_vault=true

  if $resolved_in_vault && ! $resolved_in_memory; then
    deny "Agents may read only $AGENT_MEMORY_ROOT."
  fi
  if $lexical_in_memory && ! $resolved_in_memory; then
    deny "Symlinked paths may not escape $AGENT_MEMORY_ROOT."
  fi
done < <(jq -r '
  .tool_input
  | ..
  | objects
  | to_entries[]
  | select(.key | test("^(path|paths|file_?path|notebook_?path|dir_?path|files)$"; "i"))
  | .value
  | if type == "array" then .[] else . end
  | select(type == "string")
' <<< "$input")
if $write_tool; then
  if $targets_memory; then
    continue_hook
  fi
  # Only when every target resolves below the scratch root, so a symlink
  # or a second path cannot carry an unconfirmed write elsewhere.
  if $has_target && $all_scratch; then
    continue_hook
  fi
  ask "Confirm file mutation."
fi
continue_hook
