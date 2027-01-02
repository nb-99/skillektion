import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { computeTargetFiles } from "./build-targets.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("rules/agent-rules.md is portable across Nix and non-Nix hosts", async () => {
  const rules = await readFile(path.join(root, "rules", "agent-rules.md"), "utf8");
  assert.match(rules, /^# Agent Rules/m);
  assert.match(rules, /On Nix systems, use `nix-shell -p PACKAGE_NAME --run 'COMMAND'`/);
});

test("mcp/catalog.json declares valid public servers", async () => {
  const catalog = JSON.parse(await readFile(path.join(root, "mcp", "catalog.json"), "utf8"));
  assert.equal(catalog.version, 1);
  const names = Object.keys(catalog.servers);
  assert.deepEqual(names, [...names].sort(), "mcp/catalog.json servers must be sorted");
  assert.deepEqual(names, ["context7", "gh_grep", "superlogical", "terraform"]);

  for (const [name, server] of Object.entries(catalog.servers)) {
    assert.ok(server.description.length > 0, `${name} needs a description`);
    if (server.transport === "http") {
      assert.match(server.url, /^https:\/\//, `${name} URL must use HTTPS`);
    } else if (server.transport === "stdio") {
      assert.ok(typeof server.command === "string" && server.command.length > 0);
      assert.ok(Array.isArray(server.args));
    } else {
      assert.fail(`unexpected transport for ${name}: ${server.transport}`);
    }
  }
});

test("src/agents/catalog.json entries and prompts are valid and sorted", async () => {
  const agentsDir = path.join(root, "src", "agents");
  const catalog = JSON.parse(await readFile(path.join(agentsDir, "catalog.json"), "utf8"));
  assert.equal(catalog.version, 1);
  const names = Object.keys(catalog.agents);
  assert.deepEqual(names, [...names].sort(), "src/agents/catalog.json agents must be sorted");

  for (const [name, agent] of Object.entries(catalog.agents)) {
    assert.ok(agent.description.length > 0, `${name} needs a description`);
    const prompt = await readFile(path.join(agentsDir, agent.prompt), "utf8");
    assert.ok(prompt.trim().length > 0, `${name} prompt must not be empty`);
  }
});

test("generated targets and Claude Code marketplace manifest are up to date", async () => {
  const expected = await computeTargetFiles(root);
  for (const [rel, want] of expected) {
    const got = await readFile(path.join(root, rel), "utf8");
    assert.equal(got, want, `${rel} is out of date; run \`npm run targets\``);
    assert.ok(!got.includes("{{"), `${rel} contains an unresolved template placeholder`);
  }
});

test("generated OpenCode targets are host-neutral and include baseline read-only permissions", async () => {
  const raw = await readFile(path.join(root, "targets", "opencode", "agents.json"), "utf8");
  assert.ok(!raw.includes("cleanup_temp"), "public OpenCode target must not reference host-specific cleanup_temp");

  const { agents } = JSON.parse(raw);
  for (const name of ["advisor", "code-review-agent", "council-member", "orchestrator", "scout-agent"]) {
    assert.ok(Array.isArray(agents[name]?.permissions) && agents[name].permissions.length > 0, `${name} must declare baseline permissions`);
    assert.ok(
      agents[name].permissions.some((p) => p.action === "edit" && p.resource === "*" && p.effect === "deny"),
      `${name} must deny unrestricted edits by default`,
    );
  }
  assert.ok(
    agents["scout-agent"].permissions.some((p) => p.action === "shell" && p.resource === "*" && p.effect === "deny"),
    "scout-agent must deny unrestricted shell access by default",
  );
  assert.ok(
    agents["scout-agent"].permissions.some((p) => p.action === "shell" && p.resource === "*gh api * -i*" && p.effect === "deny"),
    "scout-agent must block bundled -i short flags on gh api",
  );
});

test(".claude-plugin/marketplace.json satisfies Claude Code plugin invariants", async () => {
  // Claude Code auto-scans a top-level agents/ directory at the plugin root in
  // addition to explicit manifest agents paths; keep canonical sources under
  // src/agents/ so raw templates are never discovered as plugin agents.
  await assert.rejects(
    access(path.join(root, "agents")),
    "top-level agents/ must not exist at the Claude Code plugin root",
  );

  const marketplace = JSON.parse(
    await readFile(path.join(root, ".claude-plugin", "marketplace.json"), "utf8"),
  );
  assert.equal(marketplace.name, "skillektion");
  assert.ok(marketplace.owner?.name);
  assert.ok(Array.isArray(marketplace.plugins) && marketplace.plugins.length === 1);

  const [plugin] = marketplace.plugins;
  assert.equal(plugin.name, "skillektion");
  assert.equal(plugin.source, "./");
  assert.ok(Array.isArray(plugin.agents) && plugin.agents.length === 4);

  for (const agentPath of plugin.agents) {
    assert.ok(agentPath.startsWith("./") && !agentPath.includes(".."), `invalid plugin agent path: ${agentPath}`);
    await access(path.join(root, agentPath));
  }

  // Claude Code plugin agents ignore frontmatter hooks, so the plugin's
  // scout-agent must not expose unguarded Bash.
  const scoutAgent = await readFile(
    path.join(root, "targets", "claude-code", "agents", "scout-agent.md"),
    "utf8",
  );
  const toolsLine = scoutAgent.match(/^tools:\s*(.+)$/m)?.[1] ?? "";
  assert.ok(!/\bBash\b/.test(toolsLine), "plugin scout-agent must not expose unguarded Bash");

  // Marketplace hooks must be an inline object using exec form with onFailure: block.
  const bashMatcher = plugin.hooks?.PreToolUse?.find((m) => m.matcher === "Bash");
  assert.ok(bashMatcher, "marketplace plugin must register a PreToolUse Bash hook");
  const [cmdHook] = bashMatcher.hooks;
  assert.equal(cmdHook.command, "node");
  assert.deepEqual(cmdHook.args, ["${CLAUDE_PLUGIN_ROOT}/hooks/command-policy.mjs"]);
  assert.equal(cmdHook.onFailure, "block");
  await access(path.join(root, "hooks", "command-policy.mjs"));
});

test("nix/agents.nix and nix/mcp.nix match generated targets and reject Nix path secrets", async (t) => {
  const hasNix = spawnSync("nix", ["--version"], { encoding: "utf8" }).status === 0;
  if (!hasNix) {
    t.skip("requires nix on PATH");
    return;
  }

  const expr = `
    let
      nixpkgs = import <nixpkgs> {};
      inherit (nixpkgs) lib;
      stubPkgs = { writeText = _name: text: text; };
      agents = import ${JSON.stringify(path.join(root, "nix", "agents.nix"))} { inherit lib; };
      mcp = import ${JSON.stringify(path.join(root, "nix", "mcp.nix"))};
      pathSecretRejected = !(builtins.tryEval (
        mcp.publicServers {
          inherit lib;
          pkgs = nixpkgs;
          context7ApiKeyFile = ${path.join(root, "package.json")};
        }
      )).success;
      contextSecretRejected = !(builtins.tryEval (
        mcp.publicServers {
          inherit lib;
          pkgs = nixpkgs;
          context7ApiKeyFile = "\${${path.join(root, "package.json")}}";
        }
      )).success;
      storeSecretRejected = !(builtins.tryEval (
        mcp.publicServers {
          inherit lib;
          pkgs = nixpkgs;
          context7ApiKeyFile = "\${builtins.storeDir}/fake-secret";
        }
      )).success;
      pkgOnly = mcp.publicServers {
        inherit lib;
        pkgs = nixpkgs;
        context7Package = { type = "derivation"; meta.mainProgram = "c7"; outPath = "/nix/store/fake-c7"; };
      };
    in {
      opencode = agents.opencode {};
      copilot = agents.copilot { pkgs = stubPkgs; };
      claudeCode = agents.claudeCode { pkgs = stubPkgs; mcpPrefix = "mcp__"; };
      inherit pathSecretRejected contextSecretRejected storeSecretRejected;
      pkgOnlyCommand = pkgOnly.context7.command;
    }
  `;

  const res = spawnSync("nix", ["eval", "--impure", "--json", "--expr", expr], { encoding: "utf8" });
  if (res.status !== 0 && res.stderr.includes("cannot look up '<nixpkgs>'")) {
    t.skip("requires <nixpkgs> channel for Nix parity check");
    return;
  }
  assert.equal(res.status, 0, `nix eval failed: ${res.stderr}`);
  const out = JSON.parse(res.stdout);

  const expectedOpencode = JSON.parse(
    await readFile(path.join(root, "targets", "opencode", "agents.json"), "utf8"),
  ).agents;
  assert.deepEqual(out.opencode, expectedOpencode, "nix/agents.nix opencode output must match targets/opencode/agents.json");

  for (const [name, content] of Object.entries(out.copilot)) {
    const target = await readFile(path.join(root, "targets", "copilot", "agents", `${name}.agent.md`), "utf8");
    assert.equal(content, target, `nix/agents.nix copilot ${name} must match targets/copilot/agents/${name}.agent.md`);
  }

  for (const [name, content] of Object.entries(out.claudeCode)) {
    const target = await readFile(path.join(root, "targets", "claude-code", "agents", `${name}.md`), "utf8");
    assert.equal(content, target, `nix/agents.nix claudeCode ${name} must match targets/claude-code/agents/${name}.md`);
  }

  assert.equal(out.pathSecretRejected, true, "nix/mcp.nix must reject Nix path literals for context7ApiKeyFile");
  assert.equal(out.contextSecretRejected, true, "nix/mcp.nix must reject store-context interpolated paths for context7ApiKeyFile");
  assert.equal(out.storeSecretRejected, true, "nix/mcp.nix must reject explicit /nix/store paths for context7ApiKeyFile");
  assert.equal(out.pkgOnlyCommand, "/nix/store/fake-c7/bin/c7", "nix/mcp.nix must honor context7Package even without context7ApiKeyFile");
});
