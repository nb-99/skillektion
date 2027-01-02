#!/usr/bin/env node
// PreToolUse hook for scout-agent (via Node 20+ or Bun). Restricts Bash calls
// to a single read-only `gh` (or `rtk gh`) command with no pipes, redirections,
// command chaining, or shell expansions. Exit 2 blocks the call.

import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const READ_ONLY_SUBCOMMANDS = {
  repo: new Set(["view", "list"]),
  issue: new Set(["view", "list"]),
  pr: new Set(["view", "list", "diff", "checks", "status"]),
  release: new Set(["view", "list"]),
  run: new Set(["view", "list"]),
  workflow: new Set(["view", "list"]),
  search: new Set(["code", "commits", "issues", "prs", "repos"]),
  label: new Set(["list"]),
  ruleset: new Set(["list", "view", "check"]),
};

const API_DENIED_LONG_FLAGS = new Set([
  "--method",
  "--field",
  "--raw-field",
  "--input",
  "--web",
]);
const API_VALUE_LONG_FLAGS = new Set([
  "--cache",
  "--header",
  "--hostname",
  "--jq",
  "--preview",
  "--template",
]);
const API_DENIED_SHORT_FLAGS = new Set(["X", "f", "F", "w"]);
const API_VALUE_SHORT_FLAGS = new Set(["H", "q", "p", "t"]);

const UNQUOTED_FORBIDDEN = new Set([
  ";",
  "&",
  "|",
  "<",
  ">",
  "(",
  ")",
  "{",
  "}",
  "*",
  "?",
  "[",
  "`",
  "$",
  "\n",
  "\r",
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

export function tokenize(command) {
  const tokens = [];
  let current = "";
  let inToken = false;

  for (let i = 0; i < command.length; i++) {
    const ch = command[i];

    if (ch === " " || ch === "\t") {
      if (inToken) {
        tokens.push(current);
        current = "";
        inToken = false;
      }
      continue;
    }

    if (UNQUOTED_FORBIDDEN.has(ch)) {
      throw new Error(`shell operator or expansion (${JSON.stringify(ch)}) is not allowed`);
    }

    if (ch === "'") {
      inToken = true;
      const close = command.indexOf("'", i + 1);
      if (close === -1) throw new Error("unterminated single quote");
      current += command.slice(i + 1, close);
      i = close;
      continue;
    }

    if (ch === '"') {
      inToken = true;
      i++;
      let closed = false;
      while (i < command.length) {
        const inner = command[i];
        if (inner === '"') {
          closed = true;
          break;
        }
        if (inner === "$" || inner === "`") {
          throw new Error(`shell expansion (${JSON.stringify(inner)}) inside double quotes is not allowed`);
        }
        if (inner === "\\") {
          if (i + 1 >= command.length) throw new Error("trailing backslash in double quotes");
          const next = command[i + 1];
          if (next === "\n" || next === "\r") throw new Error("line continuation is not allowed");
          if (next === '"' || next === "\\" || next === "$" || next === "`") {
            current += next;
          } else {
            current += "\\" + next;
          }
          i += 2;
          continue;
        }
        current += inner;
        i++;
      }
      if (!closed) throw new Error("unterminated double quote");
      continue;
    }

    if (ch === "\\") {
      if (i + 1 >= command.length) throw new Error("trailing backslash");
      const next = command[i + 1];
      if (next === "\n" || next === "\r") throw new Error("line continuation is not allowed");
      inToken = true;
      current += next;
      i++;
      continue;
    }

    inToken = true;
    current += ch;
  }

  if (inToken) tokens.push(current);
  return tokens;
}

function validateGhApi(rest) {
  let afterDoubleDash = false;
  for (let i = 0; i < rest.length; i++) {
    const tok = rest[i];
    if (!afterDoubleDash && tok === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && tok.startsWith("--")) {
      const eq = tok.indexOf("=");
      const name = eq === -1 ? tok : tok.slice(0, eq);
      if (API_DENIED_LONG_FLAGS.has(name)) {
        throw new Error(`gh api flag ${name} is not allowed`);
      }
      if (eq === -1 && API_VALUE_LONG_FLAGS.has(name)) {
        i++;
      }
      continue;
    }
    if (!afterDoubleDash && tok.startsWith("-") && tok.length > 1) {
      for (let k = 1; k < tok.length; k++) {
        const ch = tok[k];
        if (API_DENIED_SHORT_FLAGS.has(ch)) {
          throw new Error(`gh api flag -${ch} is not allowed`);
        }
        if (API_VALUE_SHORT_FLAGS.has(ch)) {
          if (k === tok.length - 1) i++;
          break;
        }
      }
      continue;
    }
    const normalized = tok.replace(/^\/+/, "").toLowerCase();
    if (normalized === "graphql" || normalized.startsWith("graphql/") || normalized.startsWith("graphql?")) {
      throw new Error("gh api graphql is not allowed");
    }
  }
}

export function validateReadOnlyGh(tokens) {
  if (tokens.length === 0) throw new Error("empty command");

  let index = 0;
  if (tokens[index] === "rtk") index++;
  if (tokens[index] !== "gh") {
    throw new Error(`only read-only gh commands are allowed (got ${JSON.stringify(tokens[index] ?? "")})`);
  }

  const args = tokens.slice(index + 1);
  if (args.length === 0) throw new Error("missing gh subcommand");

  const cmd = args[0];
  if (cmd === "api") {
    validateGhApi(args.slice(1));
    return;
  }

  const allowedSubcommands = READ_ONLY_SUBCOMMANDS[cmd];
  if (!allowedSubcommands) {
    throw new Error(`gh ${cmd} is not allowed`);
  }

  const sub = args[1];
  if (!sub) throw new Error(`missing subcommand for gh ${cmd}`);
  if (sub !== "--help" && sub !== "-h" && !allowedSubcommands.has(sub)) {
    throw new Error(`gh ${cmd} ${sub} is not allowed`);
  }

  for (const tok of args.slice(2)) {
    if (tok === "--") break;
    if (tok === "-w" || tok === "--web" || tok.startsWith("--web=")) {
      throw new Error(`browser flag ${tok} is not allowed`);
    }
  }
}

function main() {
  try {
    const payload = JSON.parse(readFileSync(0, "utf8"));
    const rawTool = payload?.tool_name ?? payload?.toolName;
    if (typeof rawTool !== "string" || !rawTool) {
      throw new Error("scout-gh-guard received no tool name");
    }

    const tool = rawTool.toLowerCase();
    if (tool === "bash" || tool === "shell") {
      const command = getCommand(payload.tool_input ?? payload.toolArgs);
      if (!command) throw new Error("scout-gh-guard received no shell command");
      validateReadOnlyGh(tokenize(command));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`scout-agent may only run read-only gh commands: ${message}`);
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
