import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const url = "https://github.com/example/project/pull/17";

function monitor(t, cli, response, ...args) {
  const root = mkdtempSync(join(tmpdir(), "watch-pr-mr-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, cli), `#!/bin/sh
if [ "$SUCCESS" = yes ]; then
  case "$1 $2" in
    'api graphql') printf '%s\\n' "$RESPONSE" ;;
    'api repos/example/project/compare/main...abc123') echo 0 ;;
    *) exit 1 ;;
  esac
else
  echo "$RESPONSE" >&2
  exit 1
fi
`, { mode: 0o700 });
  const success = typeof response === "object";
  const result = spawnSync("python3", ["-I", "skills/watch-pr-mr/scripts/pr-mr-watch", "--url-only", ...args], {
    env: { PATH: `${root}:${process.env.PATH}`, XDG_STATE_HOME: root,
      SUCCESS: success ? "yes" : "no", RESPONSE: success ? JSON.stringify(response) : response },
    timeout: 4000,
    encoding: "utf8",
  });
  assert.ifError(result.error);
  return result;
}

test("snapshot and wait agree when only human approval is missing", (t) => {
  const empty = { nodes: [] };
  const pullRequest = {
    url, title: "Example", state: "OPEN", isDraft: false, headRefOid: "abc123", baseRefName: "main",
    mergeable: "MERGEABLE", mergeStateStatus: "BLOCKED", autoMergeRequest: null, reviewDecision: "REVIEW_REQUIRED",
    comments: empty, reviews: empty, reviewThreads: empty, reviewRequests: empty, commits: empty,
  };
  const reply = { data: { viewer: { login: "viewer" }, repository: { pullRequest } } };
  const snapshot = monitor(t, "gh", reply, "snapshot", url);
  assert.equal(snapshot.status, 0, snapshot.stderr);
  assert.equal(JSON.parse(snapshot.stdout).gate.verdict, "waiting-for-review");
  const wait = monitor(t, "gh", reply, "wait", url, "--until", "ready", "--settle", "0");
  assert.equal(wait.status, 0, wait.stderr);
  assert.match(wait.stdout, /result: waiting-for-review/);
});

for (const [cli, ref, message] of [
  ["gh", url, "To get started with GitHub CLI, please run: gh auth login\nAlternatively, populate the GH_TOKEN environment variable"],
  ["glab", "https://gitlab.com/example/group/project/-/merge_requests/7", "401 Unauthorized"],
  ["fgj", "https://codeberg.org/example/project/pulls/2", "HTTP 401"],
]) {
  test(`${cli} login failures stop the first poll without repeating CLI diagnostics`, (t) => {
    const result = monitor(t, cli, message, "wait", ref, "--until", "ready");
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`${cli} auth status`));
    assert.doesNotMatch(result.stderr, /GH_TOKEN|Traceback/);
  });
}

test("a transient failure can still time out and an unknown PR stays distinct", (t) => {
  assert.equal(monitor(t, "gh", "HTTP 503", "wait", url, "--timeout", "0").status, 3);
  assert.equal(monitor(t, "gh", "HTTP 404", "snapshot", url).status, 2);
  const dotRepo = monitor(t, "gh", "HTTP 404", "snapshot", "https://github.com/org/.github/pull/5");
  assert.match(dotRepo.stderr, /HTTP 404/);
});

test("the URL-only monitor rejects discovery and host overrides before running a CLI", (t) => {
  for (const args of [["17"], [url, "--host", "gitlab"], [url, "--repo", "other/project"], [`${url}/files`],
    [`${url}/pull/99`], ["https://codeberg.org/example/project/pulls/17/pulls/99"],
    ["https://gitlab.com/example/project/-/merge_requests/17/-/merge_requests/99"],
    [`${url}/`], [`${url}?tab=files`], ["https://github.com/example/project/pull/0"],
    ["https://github.com/org/../pull/5"], ["https://github.com/org/./pull/5"]]) {
    const result = monitor(t, "gh", "unexpected CLI call", "snapshot", ...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /canonical HTTPS/);
  }
});
