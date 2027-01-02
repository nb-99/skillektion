# Public MCP server catalog (mcp/catalog.json) and Home Manager projections for
# OpenCode V2, Copilot, and Claude Code.
let
  catalog = builtins.fromJSON (builtins.readFile ../mcp/catalog.json);

  fromCatalog =
    _: server:
    if server.transport == "http" then
      {
        type = "remote";
        inherit (server) url;
      }
    else
      {
        inherit (server) command;
      }
      // (if server ? args && server.args != [ ] then { inherit (server) args; } else { });
in
{
  inherit catalog;

  # Returns a Home Manager `programs.mcp.servers` attrset for the public catalog.
  # - `context7ApiKeyFile`: context-free runtime string path (never a Nix path
  #   literal or `"${./...}"` interpolation, which copies the secret into the
  #   world-readable Nix store) read at startup by a wrapper around
  #   `context7Package` (defaulting to `pkgs.context7-mcp`).
  # - `context7Package`: optional package override; when set without a key file,
  #   uses that package directly instead of the catalog's `npx` command.
  publicServers =
    {
      lib,
      pkgs,
      context7ApiKeyFile ? null,
      context7Package ? null,
    }:
    assert lib.assertMsg
      (
        context7ApiKeyFile == null
        || (
          builtins.isString context7ApiKeyFile
          && !(builtins.hasContext context7ApiKeyFile)
          && !(lib.hasPrefix builtins.storeDir context7ApiKeyFile)
        )
      )
      "nix/mcp.nix: context7ApiKeyFile must be a context-free runtime string path outside the Nix store";
    let
      base = lib.mapAttrs fromCatalog catalog.servers;
      resolvedContext7Pkg = if context7Package != null then context7Package else pkgs.context7-mcp;
      context7Wrapper = pkgs.writeShellApplication {
        name = "context7-mcp";
        text = ''
          secret_file=${lib.escapeShellArg context7ApiKeyFile}
          if [[ ! -r "$secret_file" ]]; then
            echo "Context7 API key is missing: $secret_file" >&2
            exit 1
          fi

          CONTEXT7_API_KEY="$(< "$secret_file")"
          export CONTEXT7_API_KEY
          exec ${lib.getExe resolvedContext7Pkg} "$@"
        '';
      };
    in
    base
    // lib.optionalAttrs (context7ApiKeyFile != null) {
      context7 = {
        command = "${context7Wrapper}/bin/context7-mcp";
      };
    }
    // lib.optionalAttrs (context7ApiKeyFile == null && context7Package != null) {
      context7 = {
        command = lib.getExe context7Package;
      };
    };

  # Projects `programs.mcp.servers` into OpenCode V2's `mcp.servers` shape.
  # Requires Home Manager's `lib` (for `lib.hm.mcp`). Disabled servers stay in
  # the file with `disabled = true`.
  toOpencodeServers =
    { lib, servers }:
    lib.mapAttrs (
      name: server:
      let
        s = lib.hm.mcp.transformMcpServer { inherit server; };
      in
      lib.throwIf (s ? env) "programs.mcp.servers.${name}: env is not rendered for OpenCode" (
        if s ? url then
          {
            type = "remote";
            inherit (s) url;
          }
          // lib.optionalAttrs (s ? headers) { inherit (s) headers; }
        else
          {
            type = "local";
            command = [ s.command ] ++ s.args or [ ];
          }
      )
      // lib.optionalAttrs (!(s.enabled or true)) { disabled = true; }
    ) servers;

  # Projects `programs.mcp.servers` into the shape Copilot and Claude Code read
  # (`type = "http"` for remote servers, `"stdio"` otherwise, disabled omitted).
  # Requires Home Manager's `lib` (for `lib.hm.mcp`).
  toCopilotServers =
    { lib, servers }:
    let
      transformed = lib.mapAttrs (
        _: server:
        lib.hm.mcp.transformMcpServer {
          inherit server;
          extraTransforms = [
            (server: builtins.removeAttrs server [ "type" ])
            lib.hm.mcp.addType
          ];
          exclude = [ "disabledTools" ];
        }
      ) servers;
    in
    lib.mapAttrs (_: server: builtins.removeAttrs server [ "enabled" ]) (
      lib.filterAttrs (_: server: server.enabled or true) transformed
    );
}
