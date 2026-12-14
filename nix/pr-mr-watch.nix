{
  lib,
  writeShellScriptBin,
  python3,
  gh,
  glab,
  fgj,
}:

# A sandbox can trust this entry point without trusting the checkout or its PATH.
writeShellScriptBin "pr-mr-watch" ''
  set -eu
  export PATH=${
    lib.makeBinPath [
      gh
      glab
      fgj
    ]
  }
  export GH_PROMPT_DISABLED=1 GIT_TERMINAL_PROMPT=0
  cd /
  exec ${python3}/bin/python3 -I ${../skills/watch-pr-mr/scripts/pr-mr-watch} --url-only "$@"
''
