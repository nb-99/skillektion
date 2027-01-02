#!/usr/bin/env node
// Hard denies that must not depend on permission-pattern ordering. Runs as a
// PreToolUse hook for Copilot and Claude Code (via Node 20+ or Bun; exit 2
// blocks the call). OpenCode users with opencode-secret-guard get equivalent
// and broader command refusals from its secretPrintingCommands policy.

import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Matches balanced optional quotes around a literal subcommand or flag token.
function q(literal) {
  return `(?:${literal}|'${literal}'|"${literal}")`;
}

// Matches the start of a command segment under any mix of wrappers (env,
// command, sudo, rtk, xargs, time, nice, exec, nohup, timeout — including
// common wrapper options that take a separate value), shell control keywords
// (if, then, elif, else, do, !), inline assignments, sh -c / nix-shell --run
// quoting, brace/subshell/backtick groups, or path prefix, anywhere in a
// compound command.
const WRAPPER_PREFIX = String.raw`(?:sudo(?:\s+(?:-[ugChprtU]\s+\S+|-\S+))*|env(?:\s+(?:-[uCS]\s+\S+|-\S+))*|xargs(?:\s+(?:-[ILnPdEs]\s+\S+|-\S+))*|nice(?:\s+(?:-n\s+\S+|-\S+))*|timeout(?:\s+(?:-[ks]\s+\S+|-\S+))*\s+\S+|(?:command|rtk|time|exec|nohup)(?:\s+-\S+)*|!|if|then|elif|else|do|[a-z_][a-z0-9_]*=\S+)`;
const CMD_PREFIX = String.raw`(?:^|[;&|(){}\x60])\s*(?:(?:(?:ba|z)?sh\s+(?:-\S+\s+)*|nix-shell\s+(?:[^;&|(){}\x60'"]*\s+)?(?:--run|--command)\s+)['"]\s*)?(?:${WRAPPER_PREFIX}\s+)*['"]?(?:[^;&|(){}'"\x60\s]*\/)?`;

// Leading global flags accepted before a Terraform/OpenTofu/Terragrunt
// subcommand without matching unrelated subcommands such as `plan` or `apply`.
const TF_GLOBAL_FLAGS = String.raw`(?:\s+(?:-(?:chdir|working-dir|queue-include-dir|config|tfpath)(?:=\S+|\s+\S+)|--?[a-z0-9-]+(?:=\S+)?|run(?:-all)?|--))*`;

function cmdPattern(binary, rest) {
  return new RegExp(`${CMD_PREFIX}${binary}['"]?${rest}`, "im");
}

const END = String.raw`(?=$|[\s;&|()'"\x60])`;

const HARD_DENY_RULES = [
  {
    pattern: cmdPattern(
      "aws",
      String.raw`(?:\s+[^;&|()\s]+)*\s+${q("eks")}(?:\s+[^;&|()\s]+)*\s+${q("get-token")}${END}`,
    ),
    message: "AWS EKS token retrieval is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "gh",
      String.raw`(?:\s+[^;&|()\s]+)*\s+${q("auth")}(?:\s+[^;&|()\s]+)*\s+(?:${q("token")}|${q("status")}(?:\s+[^;&|()\s]+)*\s+(?:${q("--show-token(?:=true)?")}|${q("-[a-zA-Z]*t")}))${END}`,
    ),
    message: "GitHub CLI token printing is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "glab",
      String.raw`(?:\s+[^;&|()\s]+)*\s+${q("auth")}(?:\s+[^;&|()\s]+)*\s+${q("status")}(?:\s+[^;&|()\s]+)*\s+(?:${q("--show-token(?:=true)?")}|${q("-[a-zA-Z]*t")})${END}`,
    ),
    message: "GitLab CLI token printing is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "(?:kubectl|k)",
      String.raw`(?:\s+[^;&|()\s]+)*\s+${q("config")}(?:\s+[^;&|()\s]+)*\s+${q("view")}(?:\s+[^;&|()\s]+)*\s+${q("--raw(?:=true)?")}${END}`,
    ),
    message: "Raw kubeconfig printing is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "security",
      String.raw`(?:\s+[^;&|()\s]+)*\s+${q("find-(?:generic|internet)-password")}${END}`,
    ),
    message: "macOS Keychain password retrieval is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "sops",
      String.raw`(?:\s+[^;&|()\s]+)*\s+(?:${q("--decrypt")}|${q("decrypt")}|${q("-[a-zA-Z]*d")})${END}`,
    ),
    message: "SOPS decryption to output is blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "(?:terraform|tofu|terragrunt)",
      `${TF_GLOBAL_FLAGS}${String.raw`\s+(?:${q("show")}(?:\s+[^;&|()\s]+)*\s+${q("--?json(?:=true)?")}|${q("state")}(?:\s+[^;&|()\s]+)*\s+${q("pull")}|${q("output")})${END}`}`,
    ),
    message: "Terraform/OpenTofu/Terragrunt state, output, and JSON show commands are blocked by agent command policy",
  },
  {
    pattern: cmdPattern(
      "ansible-vault",
      String.raw`(?:\s+[^;&|()\s]+)*\s+(?:${q("view")}|${q("decrypt")}|${q("edit")})${END}`,
    ),
    message: "Ansible Vault secret viewing, editing, and decryption are blocked by agent command policy",
  },
];

// `kubectl get secret(s)` with an output format that prints secret values,
// matching all three flag/resource orderings (`get ... secret ... -o <fmt>`,
// `-o <fmt> ... get ... secret`, and `get ... -o <fmt> ... secret`), standalone
// `--template`, comma-separated resource lists (`secret,configmap`), and simply
// quoted tokens. Formats that carry no values (default table, `-o name`,
// `-o wide`) do not match.
const KUBECTL_SECRET_RESOURCE = String.raw`['"]?(?:[^;&|(){}'"\s]*,)?secrets?(?:,[^;&|(){}'"\s]*|\/[^;&|(){}'"\s]+)?['"]?${END}`;
const KUBECTL_VALUE_FMTS = String.raw`(?:yaml|json|jsonpath(?:-file)?|go-template(?:-file)?|template(?:-file)?|custom-columns(?:-file)?)`;
const KUBECTL_SECRET_VALUE_FORMAT = String.raw`(?:(?:${q("--output")}|${q("-o")})\s+['"]?${KUBECTL_VALUE_FMTS}|['"]?(?:--output=|-o=?)${KUBECTL_VALUE_FMTS}|['"]?--template(?:=|\s+))`;
const KUBECTL_SECRET_VALUE = new RegExp(
  [
    `${CMD_PREFIX}(?:kubectl|k)['"]?(?:\\s+[^;&|()\\s]+)*\\s+${q("get")}(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_RESOURCE}(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_VALUE_FORMAT}`,
    `${CMD_PREFIX}(?:kubectl|k)['"]?(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_VALUE_FORMAT}(?:\\s+[^;&|()\\s]+)*\\s+${q("get")}(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_RESOURCE}`,
    `${CMD_PREFIX}(?:kubectl|k)['"]?(?:\\s+[^;&|()\\s]+)*\\s+${q("get")}(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_VALUE_FORMAT}(?:\\s+[^;&|()\\s]+)*\\s+${KUBECTL_SECRET_RESOURCE}`,
  ].join("|"),
  "im",
);

// Filters, printers, and subshells whose output still surfaces the secret in
// tool stdout or the clipboard rather than consuming it inside another tool.
const SECRET_PRINTING_BINARIES = new Set([
  "kubectl",
  "k",
  "sh",
  "bash",
  "zsh",
  "dash",
  "fish",
  "eval",
  "base64",
  "jq",
  "yq",
  "cat",
  "head",
  "tail",
  "cut",
  "tr",
  "sed",
  "awk",
  "gawk",
  "grep",
  "rg",
  "tee",
  "echo",
  "printf",
  "bat",
  "less",
  "more",
  "od",
  "xxd",
  "hexdump",
  "strings",
  "wc",
  "sort",
  "uniq",
  "rev",
  "nl",
  "fold",
  "fmt",
  "column",
  "paste",
  "pr",
  "tac",
  "env",
  "printenv",
  "set",
  "declare",
  "typeset",
  "export",
  "logger",
  "pbcopy",
  "xclip",
  "xsel",
  "wl-copy",
]);

// Intermediate pipeline stages that copy secret values to files, logs, or the
// clipboard even when a legitimate consuming tool sits at the end of the pipe.
const INTERMEDIATE_LEAK_BINARIES = new Set([
  "tee",
  "logger",
  "pbcopy",
  "xclip",
  "xsel",
  "wl-copy",
]);

// Short options that consume a separate following argument token per wrapper.
const WRAPPER_VALUE_FLAGS = {
  sudo: new Set(["-u", "-g", "-C", "-h", "-p", "-r", "-t", "-U"]),
  env: new Set(["-u", "-C", "-S"]),
  xargs: new Set(["-I", "-L", "-n", "-P", "-d", "-E", "-s"]),
  nice: new Set(["-n"]),
  timeout: new Set(["-k", "-s"]),
};

const LEADING_WRAPPERS = new Set([
  "env",
  "command",
  "sudo",
  "rtk",
  "xargs",
  "time",
  "nice",
  "exec",
  "nohup",
]);

function getCommand(args) {
  if (typeof args === "string") {
    try {
      return getCommand(JSON.parse(args)) ?? args;
    } catch {
      return args;
    }
  }
  if (!args || typeof args !== "object") return undefined;
  const command = args.command;
  return typeof command === "string" ? command : undefined;
}

// Returns the basename of the effective binary invoked by a single pipeline
// stage, skipping inline env assignments and transparent wrappers (including
// wrapper flags that take a separate value token).
function stageBinary(stage) {
  const tokens = stage.trim().match(/(?:'[^']*'|"[^"]*"|\S+)/g);
  if (!tokens) return undefined;

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i].replace(/^['"]|['"]$/g, "");
    if (!raw) continue;
    if (/^[a-zA-Z_][a-zA-Z0-9_]*=/.test(raw)) continue;
    const base = raw.split("/").pop()?.toLowerCase() ?? "";
    if (base === "timeout" || LEADING_WRAPPERS.has(base)) {
      const valueFlags = WRAPPER_VALUE_FLAGS[base];
      while (i + 1 < tokens.length) {
        const next = tokens[i + 1].replace(/^['"]|['"]$/g, "");
        if (next === "--") {
          i++;
          break;
        }
        if (!next.startsWith("-")) break;
        i++;
        if (valueFlags?.has(next) && i + 1 < tokens.length) {
          i++;
        }
      }
      if (base === "timeout" && i + 1 < tokens.length) i++;
      continue;
    }
    return base;
  }
  return undefined;
}

// Splits a shell snippet on an unquoted delimiter (single char `|` or compound
// separators `;`, `&&`, `||`, `\n`), ignoring delimiters inside quotes or `$(...)`.
function splitTopLevel(input, mode) {
  const parts = [];
  let start = 0;
  let quote = null;
  let substDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      i++;
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
      else if (ch === "$" && input[i + 1] === "(") {
        substDepth++;
        i++;
      } else if (ch === ")" && substDepth > 0) {
        substDepth--;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "$" && input[i + 1] === "(") {
      substDepth++;
      i++;
      continue;
    }
    if (ch === "(") {
      substDepth++;
      continue;
    }
    if (ch === ")" && substDepth > 0) {
      substDepth--;
      continue;
    }
    if (substDepth > 0) continue;

    if (mode === "compound") {
      if (ch === ";" || ch === "\n") {
        parts.push(input.slice(start, i));
        start = i + 1;
      } else if ((ch === "&" && input[i + 1] === "&") || (ch === "|" && input[i + 1] === "|")) {
        parts.push(input.slice(start, i));
        i++;
        start = i + 1;
      }
    } else if (ch === "|" && input[i + 1] !== "|" && input[i - 1] !== "|") {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

// Strips `$(...)` and backtick substitutions so we can inspect the outer
// commands and redirections without matching tokens inside the substitution,
// and returns the raw substitution bodies so secret-producing pipelines inside
// them are inspected too.
function stripSubstitutions(input) {
  let out = "";
  const bodies = [];
  let quote = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote === "'") {
      out += ch;
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === "\\") {
      out += ch + (input[i + 1] ?? "");
      i++;
      continue;
    }
    if (ch === "$" && input[i + 1] === "(") {
      let depth = 1;
      const bodyStart = i + 2;
      i += 2;
      while (i < input.length && depth > 0) {
        if (input[i] === "\\") i += 2;
        else if (input[i] === "(") {
          depth++;
          i++;
        } else if (input[i] === ")") {
          depth--;
          i++;
        } else {
          i++;
        }
      }
      bodies.push(input.slice(bodyStart, depth === 0 ? i - 1 : i));
      i--;
      out += "SUBST";
      continue;
    }
    if (ch === "`") {
      const bodyStart = i + 1;
      i++;
      while (i < input.length && input[i] !== "`") {
        if (input[i] === "\\") i++;
        i++;
      }
      bodies.push(input.slice(bodyStart, i));
      out += "SUBST";
      continue;
    }
    if (quote === '"') {
      if (ch === '"') quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    }
    out += ch;
  }
  return { stripped: out, bodies };
}

// True when a command redirects stdout to a file (ignoring stderr discards like
// `2>/dev/null` and `2>&1`).
function hasStdoutFileRedirect(command) {
  const withoutSafeStderr = command.replace(/\b2>\s*(?:\/dev\/null|&1)\b/g, "");
  return /(^|[^0-9])(?:1?>|>>|&>)\s*\S/.test(withoutSafeStderr);
}

// Rejects secret-copying stages (such as `tee` or clipboard sinks) inside a
// secret-bearing pipeline or nested substitution body.
function checkSecretPipelineStages(segment) {
  const stages = splitTopLevel(segment, "pipe");
  for (const stage of stages) {
    const trimmedStage = stage.trim();
    if (trimmedStage.startsWith("(") || trimmedStage.startsWith("{")) {
      throw new Error("Wrapping Kubernetes secret commands in shell groups is blocked by agent command policy");
    }
    const bin = stageBinary(trimmedStage);
    if (bin && INTERMEDIATE_LEAK_BINARIES.has(bin)) {
      throw new Error(`Copying Kubernetes secret values through ${bin} is blocked by agent command policy`);
    }
  }
}

function checkSecretSubstitutionBody(body) {
  if (!KUBECTL_SECRET_VALUE.test(body)) return;
  if (hasStdoutFileRedirect(body)) {
    throw new Error("Redirecting Kubernetes secret values to a file is blocked by agent command policy");
  }
  const { stripped, bodies } = stripSubstitutions(body);
  for (const nested of bodies) {
    checkSecretSubstitutionBody(nested);
  }
  for (const segment of splitTopLevel(stripped, "compound")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    checkSecretPipelineStages(trimmed);
  }
}

// Allows `kubectl get secret -o <value-format>` only when its output feeds
// directly into another non-printing tool (via a pipe or `$(...)`) with no
// stdout file redirection, no intermediate copying stage (`tee`, clipboard),
// and no printing/dumping outer command or bare shell group.
function denyUnsafeKubectlSecret(command) {
  if (!KUBECTL_SECRET_VALUE.test(command)) return;

  if (hasStdoutFileRedirect(command)) {
    throw new Error("Redirecting Kubernetes secret values to a file is blocked by agent command policy");
  }

  // Inspect secret-bearing substitutions before stripping them.
  const { stripped, bodies } = stripSubstitutions(command);
  for (const body of bodies) {
    checkSecretSubstitutionBody(body);
  }

  // Check every top-level command segment in the shell line.
  for (const segment of splitTopLevel(stripped, "compound")) {
    const trimmed = segment.trim();
    if (!trimmed) continue;
    const stages = splitTopLevel(trimmed, "pipe");
    const lastStage = (stages[stages.length - 1] ?? "").trim();
    const lastBin = stageBinary(lastStage);
    // If this segment itself runs `kubectl get secret` at top level, require a
    // non-printing consumer at the end of the pipeline and no copying stages.
    if (KUBECTL_SECRET_VALUE.test(trimmed)) {
      checkSecretPipelineStages(trimmed);
      if (
        !lastBin ||
        lastStage.startsWith("(") ||
        lastStage.startsWith("{") ||
        SECRET_PRINTING_BINARIES.has(lastBin)
      ) {
        throw new Error(
          "Printing Kubernetes secret values to stdout is blocked; pass the value directly to the consuming tool",
        );
      }
      continue;
    }
    // If another segment in the same shell call prints values (e.g.
    // `PW=$(kubectl get secret ...); echo "$PW"`), block it.
    if (lastBin && SECRET_PRINTING_BINARIES.has(lastBin)) {
      throw new Error(
        "Printing a captured Kubernetes secret value is blocked by agent command policy",
      );
    }
  }
}

export function enforcePolicy(command) {
  for (const rule of HARD_DENY_RULES) {
    if (rule.pattern.test(command)) {
      throw new Error(rule.message);
    }
  }
  denyUnsafeKubectlSecret(command);
}

function main() {
  try {
    const payload = JSON.parse(readFileSync(0, "utf8"));
    const rawTool = payload?.tool_name ?? payload?.toolName;
    if (typeof rawTool !== "string" || !rawTool) {
      throw new Error("Command policy received no tool name");
    }

    const tool = rawTool.toLowerCase();
    if (
      tool === "bash" ||
      tool === "shell" ||
      tool === "powershell" ||
      tool === "run_in_terminal" ||
      tool === "runterminalcommand"
    ) {
      const command = getCommand(payload.tool_input ?? payload.toolArgs);
      if (!command) throw new Error("Command policy received no shell command");
      enforcePolicy(command);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}
