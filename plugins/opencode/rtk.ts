// OpenCode V2 plugin that rewrites shell commands through `rtk`.
// Place this file as `index.ts` inside a plugin directory, or consume it via
// `nix/opencode-plugins.nix` (which pins the rtk binary path and keeps it
// togglable). The host types are a structural slice of @opencode/plugin to
// avoid a build-time dependency.
import { spawnSync } from "node:child_process";

const RTK_BIN = process.env.OPENCODE_RTK_BIN || "rtk";

type ExecuteBefore = { tool: string; input: unknown };

type Context = {
  tool: {
    hook(
      name: "execute.before",
      callback: (event: ExecuteBefore) => void,
    ): Promise<unknown>;
  };
};

export default {
  id: "rtk-rewrite",
  // execute.before runs before the tool's permission check, so permissions
  // match the rewritten command.
  setup: async (ctx: Context) => {
    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool !== "shell") return;
      const input = event.input as { command?: unknown } | null;
      if (!input || typeof input.command !== "string" || !input.command) return;

      try {
        const result = spawnSync(RTK_BIN, ["rewrite", input.command], {
          encoding: "utf8",
          timeout: 5000,
        });
        const rewritten = result.stdout.trim();
        // V2 hooks replace event.input rather than mutating it.
        if (rewritten && rewritten !== input.command) {
          event.input = { ...input, command: rewritten };
        }
      } catch {
        // Rewriting must never prevent the original command from running.
      }
    });
  },
};
