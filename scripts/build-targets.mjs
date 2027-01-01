#!/usr/bin/env node
// Generates deterministic client target files under targets/ and
// .claude-plugin/marketplace.json from the canonical sources in rules/,
// src/agents/, hooks/, and mcp/.
//
// Usage:
//   node scripts/build-targets.mjs          Write generated files
//   node scripts/build-targets.mjs --check  Fail if generated files are out of date

import { realpathSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function renderPrompt(template, clientConfig, ghCliGuide) {
  let out = template;
  if (out.includes("{{scratch}}")) {
    if (!clientConfig.scratch) {
      throw new Error("Template expects {{scratch}} but client config omits scratch");
    }
    out = out.replaceAll("{{scratch}}", clientConfig.scratch);
  }
  if (out.includes("{{delegation}}")) {
    const block = clientConfig.delegation ? `\n${clientConfig.delegation}\n` : "";
    out = out.replaceAll("{{delegation}}", block);
  }
  if (out.includes("{{gh_cli_guide}}")) {
    const block = clientConfig.includeGhCliGuide ? `\n${ghCliGuide.trim()}\n` : "";
    out = out.replaceAll("{{gh_cli_guide}}", block);
  }
  return out.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function resolveDescription(agent, clientConfig) {
  if (clientConfig.description) return clientConfig.description;
  if (clientConfig.descriptionSuffix) {
    return `${agent.description} ${clientConfig.descriptionSuffix}`;
  }
  return agent.description;
}

function renderCopilotAgent(name, agent, clientConfig, body) {
  const description = resolveDescription(agent, clientConfig);
  const lines = [
    "---",
    `name: ${JSON.stringify(name)}`,
    `description: ${JSON.stringify(description)}`,
  ];
  if (clientConfig.tools.length <= 6) {
    lines.push(`tools: [${clientConfig.tools.map((t) => JSON.stringify(t)).join(", ")}]`);
  } else {
    lines.push("tools:");
    for (const tool of clientConfig.tools) {
      lines.push(`  - ${JSON.stringify(tool)}`);
    }
  }
  if (clientConfig.userInvocable) {
    lines.push("user-invocable: true");
  }
  if (clientConfig.disableModelInvocation) {
    lines.push("disable-model-invocation: true");
  }
  lines.push("---", "");
  return `${lines.join("\n")}\n${body}`;
}

function renderClaudeCodeAgent(name, agent, clientConfig, body) {
  const description = resolveDescription(agent, clientConfig);
  const lines = [
    "---",
    `name: ${name}`,
    `description: ${JSON.stringify(description)}`,
  ];
  if (clientConfig.tools) {
    const mcpTools = (clientConfig.mcpServers ?? []).map((s) => `mcp__${s}__*`);
    lines.push(`tools: ${[...clientConfig.tools, ...mcpTools].join(", ")}`);
  }
  if (clientConfig.disallowedTools) {
    lines.push(`disallowedTools: ${clientConfig.disallowedTools.join(", ")}`);
  }
  if (clientConfig.defaultModel) {
    lines.push(`model: ${clientConfig.defaultModel}`);
  }
  if (clientConfig.effort) {
    lines.push(`effort: ${clientConfig.effort}`);
  }
  lines.push("---", "");
  return `${lines.join("\n")}\n${body}`;
}

function renderOpencodeMcp(mcpCatalog) {
  const servers = {};
  for (const [name, server] of Object.entries(mcpCatalog.servers)) {
    if (server.transport === "http") {
      servers[name] = { type: "remote", url: server.url };
    } else if (server.transport === "stdio") {
      servers[name] = {
        type: "local",
        command: [server.command, ...(server.args ?? [])],
      };
    } else {
      throw new Error(`Unsupported MCP transport for ${name}: ${server.transport}`);
    }
  }
  return `${JSON.stringify({ mcp: { servers } }, null, 2)}\n`;
}

function renderStandardMcp(mcpCatalog) {
  const mcpServers = {};
  for (const [name, server] of Object.entries(mcpCatalog.servers)) {
    if (server.transport === "http") {
      mcpServers[name] = { type: "http", url: server.url };
    } else if (server.transport === "stdio") {
      mcpServers[name] = {
        type: "stdio",
        command: server.command,
        args: server.args ?? [],
      };
    } else {
      throw new Error(`Unsupported MCP transport for ${name}: ${server.transport}`);
    }
  }
  return `${JSON.stringify({ mcpServers }, null, 2)}\n`;
}

export async function computeTargetFiles(repoRoot = root) {
  const rulesText = await readFile(path.join(repoRoot, "rules", "agent-rules.md"), "utf8");
  const agentsDir = path.join(repoRoot, "src", "agents");
  const agentsCatalog = JSON.parse(await readFile(path.join(agentsDir, "catalog.json"), "utf8"));
  const mcpCatalog = JSON.parse(
    await readFile(path.join(repoRoot, "mcp", "catalog.json"), "utf8"),
  );
  const ghCliGuide = await readFile(path.join(agentsDir, "scout-agent-gh.md"), "utf8");

  const files = new Map();

  // OpenCode targets
  files.set("targets/opencode/AGENTS.md", rulesText);
  files.set("targets/opencode/mcp.json", renderOpencodeMcp(mcpCatalog));
  const opencodeAgents = {};

  // Copilot targets
  files.set(
    "targets/copilot/instructions/shared-rules.instructions.md",
    [
      "---",
      "name: 'Shared Rules'",
      "description: 'Generally applicable engineering, delegation, and workflow rules'",
      "applyTo: '**'",
      "---",
      "",
      rulesText.trimEnd(),
      "",
    ].join("\n"),
  );
  files.set("targets/copilot/mcp-config.json", renderStandardMcp(mcpCatalog));
  files.set(
    "targets/copilot/hooks/command-policy.json",
    `${JSON.stringify(
      {
        version: 1,
        hooks: {
          preToolUse: [
            {
              type: "command",
              command: 'node "${COPILOT_HOME:-$HOME/.copilot}/hooks/command-policy.mjs"',
              timeoutSec: 5,
            },
          ],
        },
      },
      null,
      2,
    )}\n`,
  );

  // Claude Code targets
  const claudeCommandPolicyHooks = {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [
          {
            type: "command",
            command: "node",
            args: ["${CLAUDE_PLUGIN_ROOT}/hooks/command-policy.mjs"],
            timeout: 5,
            onFailure: "block",
          },
        ],
      },
    ],
  };
  files.set("targets/claude-code/mcp.json", renderStandardMcp(mcpCatalog));

  const claudeAgentPaths = [];
  for (const name of Object.keys(agentsCatalog.agents).sort()) {
    const agent = agentsCatalog.agents[name];
    const template = await readFile(path.join(agentsDir, agent.prompt), "utf8");

    if (agent.clients.opencode) {
      const cfg = agent.clients.opencode;
      const entry = {
        mode: cfg.mode,
        description: resolveDescription(agent, cfg),
        system: renderPrompt(template, cfg, ghCliGuide).trimEnd(),
      };
      if (Array.isArray(cfg.permissions) && cfg.permissions.length > 0) {
        entry.permissions = cfg.permissions;
      }
      opencodeAgents[name] = entry;
    }

    if (agent.clients.copilot) {
      const cfg = agent.clients.copilot;
      const body = renderPrompt(template, cfg, ghCliGuide);
      files.set(
        `targets/copilot/agents/${name}.agent.md`,
        renderCopilotAgent(name, agent, cfg, body),
      );
    }

    if (agent.clients.claudeCode) {
      const cfg = agent.clients.claudeCode;
      const body = renderPrompt(template, cfg, ghCliGuide);
      const relPath = `targets/claude-code/agents/${name}.md`;
      files.set(relPath, renderClaudeCodeAgent(name, agent, cfg, body));
      claudeAgentPaths.push(`./${relPath}`);
    }
  }

  files.set(
    "targets/opencode/agents.json",
    `${JSON.stringify({ agents: opencodeAgents }, null, 2)}\n`,
  );

  files.set(
    ".claude-plugin/marketplace.json",
    `${JSON.stringify(
      {
        name: "skillektion",
        description: "Curated portable agent skills, shared subagents, rules, and credential-command guardrails",
        owner: {
          name: "nb-99",
          url: "https://github.com/nb-99/skillektion",
        },
        plugins: [
          {
            name: "skillektion",
            source: "./",
            description: "Portable agent skills catalog, shared subagents (advisor, code-review-agent, orchestrator, scout-agent), and Bash credential-command policy hook",
            agents: claudeAgentPaths,
            hooks: claudeCommandPolicyHooks,
          },
        ],
      },
      null,
      2,
    )}\n`,
  );

  return files;
}

async function listFilesRecursive(dir, prefix = "") {
  const results = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return results;
    throw error;
  }
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listFilesRecursive(abs, rel)));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results.sort();
}

async function main() {
  const check = process.argv.includes("--check");
  const expected = await computeTargetFiles(root);
  const existingTargets = await listFilesRecursive(path.join(root, "targets"), "targets");

  if (check) {
    const problems = [];
    for (const rel of existingTargets) {
      if (!expected.has(rel)) {
        problems.push(`unexpected generated file: ${rel}`);
      }
    }
    for (const [rel, want] of expected) {
      let got;
      try {
        got = await readFile(path.join(root, rel), "utf8");
      } catch (error) {
        if (error.code === "ENOENT") {
          problems.push(`missing generated file: ${rel}`);
          continue;
        }
        throw error;
      }
      if (got !== want) {
        problems.push(`out-of-date generated file: ${rel}`);
      }
    }
    if (problems.length > 0) {
      for (const problem of problems) {
        console.error(problem);
      }
      console.error("Run `npm run targets` to regenerate targets/ and .claude-plugin/marketplace.json.");
      process.exit(1);
    }
    console.log(`Verified ${expected.size} generated target files.`);
    return;
  }

  for (const rel of existingTargets) {
    if (!expected.has(rel)) {
      await rm(path.join(root, rel));
    }
  }
  for (const [rel, content] of expected) {
    const abs = path.join(root, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content, "utf8");
  }
  console.log(`Generated ${expected.size} target files.`);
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
  await main();
}
