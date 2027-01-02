# Builds OpenCode V2 plugin directories from plugins/opencode/ with per-plugin
# toggles so consumers can enable or disable rtk and gradle-daemon independently.
{
  lib,
  pkgs,
  enableRtk ? false,
  enableGradleDaemon ? false,
  rtkPackage ? pkgs.rtk,
}:

let
  rtkSource = builtins.readFile ../plugins/opencode/rtk.ts;
  rtkMarker = ''const RTK_BIN = process.env.OPENCODE_RTK_BIN || "rtk";'';
  rtkPinned =
    assert lib.assertMsg (lib.hasInfix rtkMarker rtkSource)
      "plugins/opencode/rtk.ts must define RTK_BIN";
    pkgs.writeText "rtk.ts" (
      builtins.replaceStrings [ rtkMarker ] [ ''const RTK_BIN = "${lib.getExe rtkPackage}";'' ] rtkSource
    );

  # OpenCode V2 loads a plugin directory via index.ts and drops symlinks whose
  # real path leaves that directory, so each plugin is installed as a copy.
  rtkPlugin = pkgs.runCommand "opencode-rtk-plugin" { } ''
    install -Dm444 ${rtkPinned} "$out/index.ts"
  '';

  gradleDaemonPlugin = pkgs.runCommand "opencode-gradle-daemon" { } ''
    install -Dm444 ${../plugins/opencode/gradle-daemon.ts} "$out/index.ts"
  '';
in
{
  packages = lib.optional enableRtk rtkPackage;
  plugins =
    lib.optional enableRtk "file://${rtkPlugin}"
    ++ lib.optional enableGradleDaemon "file://${gradleDaemonPlugin}";
}
