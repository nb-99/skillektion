// OpenCode V2 plugin that scopes Gradle's daemon registry to the starting
// shell's working directory so a daemon started inside one project's sandbox
// is not reused across projects with different sandboxes.
import { createHash } from "node:crypto";
import { homedir } from "node:os";

type ShellEvent = { cwd: string; env: Record<string, string | undefined> };
type Context = {
  shell: {
    hook(name: "create.before", callback: (event: ShellEvent) => void): Promise<unknown>;
  };
};

export default {
  id: "gradle-daemon",
  async setup(ctx: Context) {
    await ctx.shell.hook("create.before", ({ cwd, env }) => {
      // A daemon inherits its starting shell's project-specific sandbox. Keep
      // discovery local to that working directory, but share Gradle user settings.
      const key = createHash("sha256").update(cwd).digest("hex");
      const registry = `${homedir()}/.local/share/opencode/gradle-daemon/${key}`;
      const options = env.GRADLE_OPTS ?? process.env.GRADLE_OPTS;
      env.GRADLE_OPTS = [options, `-Dorg.gradle.daemon.registry.base=${registry}`].filter(Boolean).join(" ");
    });
  },
};
