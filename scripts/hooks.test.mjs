import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const commandPolicy = path.join(root, "hooks", "command-policy.mjs");
const scoutGhGuard = path.join(root, "hooks", "scout-gh-guard.mjs");

function runNodeHook(script, payload) {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  return spawnSync(process.execPath, [script], { input, encoding: "utf8" });
}

test("command-policy hook enforces credential and secret rules", () => {
  const allow = 0;
  const block = 2;

  const cases = [
    // AWS EKS token
    [allow, "Bash", "aws sts get-caller-identity"],
    [allow, "Bash", "aws eks update-kubeconfig --name prod"],
    [allow, "Bash", "aws eks describe-cluster --name prod"],
    [allow, "Bash", "echo get-token"],
    [allow, "read", "aws eks get-token"],
    [block, "Bash", "aws eks get-token --cluster-name prod"],
    [block, "bash", "aws --profile x eks get-token --cluster-name prod"],
    [block, "run_in_terminal", "AWS_PROFILE=x aws eks get-token --cluster-name prod"],
    [block, "Bash", "kubectl get pods; sudo aws eks get-token --cluster-name prod"],
    [block, "Bash", "sudo -u root aws eks get-token --cluster-name prod"],
    [block, "Bash", "sudo -u root gh auth token"],
    [block, "Bash", "env -u FOO gh auth token"],
    [block, "Bash", "nice -n 10 gh auth token"],
    [block, "Bash", "timeout -k 5 10 gh auth token"],
    [block, "Bash", "gh auth 'token'"],
    [block, "Bash", 'gh auth "token"'],
    [block, "Bash", "kubectl config view '--raw'"],
    [block, "Bash", "sops '-d' secrets.enc.yaml"],
    [block, "Bash", "terraform 'output' db_password"],
    [block, "powershell", "gh auth token"],
    [block, "PowerShell", "aws eks get-token --cluster-name prod"],
    [block, "Bash", "/usr/local/bin/aws eks get-token --cluster-name prod | jq ."],
    [block, "Bash", "sh -c 'aws eks get-token --cluster-name prod'"],
    [block, "Bash", "env AWS_REGION=eu-central-1 rtk aws eks get-token --cluster-name prod"],

    // GitHub / GitLab tokens and common shell wrappers
    [allow, "Bash", "gh auth status"],
    [block, "Bash", "gh auth status -t"],
    [block, "Bash", "gh auth status --show-token"],
    [block, "Bash", "gh auth status --show-token=true"],
    [block, "Bash", "gh auth token"],
    [block, "Bash", "  gh auth token"],
    [block, "Bash", "{ gh auth token; }"],
    [block, "Bash", "rtk gh auth token --hostname github.com"],
    [block, "Bash", "nix-shell -p gh --run 'gh auth token'"],
    [block, "Bash", "timeout 10 gh auth token"],
    [block, "Bash", "time gh auth token"],
    [block, "Bash", "echo `gh auth token`"],
    [block, "Bash", "if gh auth token; then :; fi"],
    [allow, "Bash", "glab auth status"],
    [block, "Bash", "glab auth status -t"],
    [block, "Bash", "glab auth status --show-token"],

    // Raw kubeconfig
    [allow, "Bash", "kubectl config view"],
    [block, "Bash", "kubectl config view --raw"],
    [block, "Bash", "k config view --minify --raw=true"],

    // macOS Keychain
    [allow, "Bash", "security dump-trust-settings"],
    [block, "Bash", "security find-generic-password -s foo -w"],
    [block, "Bash", "security find-internet-password -s example.com -w"],

    // SOPS
    [allow, "Bash", "sops -e secrets.yaml"],
    [allow, "Bash", "sops --encrypt secrets.yaml"],
    [block, "Bash", "sops -d secrets.enc.yaml"],
    [block, "Bash", "sops --decrypt secrets.enc.yaml"],
    [block, "Bash", "sops decrypt secrets.enc.yaml"],

    // Terraform / OpenTofu / Terragrunt (anchored to subcommand position)
    [allow, "Bash", "terraform plan"],
    [allow, "Bash", "terraform plan -out output.tfplan"],
    [allow, "Bash", "terraform apply output.tfplan"],
    [allow, "Bash", "terraform fmt output/"],
    [allow, "Bash", "tofu state list"],
    [allow, "Bash", "terragrunt state list"],
    [block, "Bash", "terraform show -json"],
    [block, "Bash", "tofu show --json plan.tfplan"],
    [block, "Bash", "terragrunt run -- show --json=true"],
    [block, "Bash", "terraform state pull"],
    [block, "Bash", "tofu -chdir=infra state pull"],
    [block, "Bash", "tofu -chdir infra state pull"],
    [block, "Bash", "terragrunt run -- state pull"],
    [block, "Bash", "terraform output db_password"],
    [block, "Bash", "terraform -chdir=infra output db_password"],
    [block, "Bash", "terragrunt run -- output -json=true"],
    [block, "Bash", "nix-shell -p terraform --run 'terraform output -json'"],

    // Ansible Vault
    [allow, "Bash", "ansible-vault encrypt secrets.yml"],
    [allow, "Bash", "ansible-vault rekey secrets.yml"],
    [block, "Bash", "ansible-vault view secrets.yml"],
    [block, "Bash", "ansible-vault decrypt secrets.yml"],
    [block, "Bash", "EDITOR=cat ansible-vault edit secrets.yml"],

    // Kubernetes secret values: allow metadata and direct tool consumption, block printing/files/copying
    [allow, "Bash", "kubectl get secrets"],
    [allow, "Bash", "kubectl get secret my-sec -o name"],
    [allow, "Bash", "kubectl get secret my-sec -o wide"],
    [allow, "Bash", "kubectl describe secret my-sec"],
    [allow, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d | docker login ghcr.io -u user --password-stdin"],
    [allow, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' 2>/dev/null | base64 -d | helm registry login ghcr.io -u user --password-stdin"],
    [allow, "Bash", "TOKEN=$(kubectl get secret my-sec -o jsonpath='{.data.token}' | base64 -d) curl -sf -H \"Authorization: Bearer $TOKEN\" https://api.example.com/health"],
    [allow, "Bash", "docker login ghcr.io -u user -p \"$(kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d)\""],

    [block, "Bash", "kubectl get secret my-sec -o yaml"],
    [block, "Bash", "kubectl get secret my-sec -oyaml"],
    [block, "Bash", "kubectl get secret my-sec -ojson"],
    [block, "Bash", "kubectl get secret/my-sec -o yaml"],
    [block, "Bash", "kubectl -n prod -o yaml get secret my-sec"],
    [block, "Bash", "kubectl get -o yaml secret my-sec"],
    [block, "Bash", "kubectl get secret,configmap my-sec -o yaml"],
    [block, "Bash", "kubectl get configmap,secrets my-sec -o json"],
    [block, "Bash", "kubectl get 'secret' my-sec '-o' 'yaml'"],
    [block, "Bash", "kubectl get secret my-sec --template='{{.data.pw}}' | base64 -d"],
    [block, "Bash", "kubectl get secret my-sec -o json | jq -r .data.pw | base64 -d"],
    [block, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d"],
    [block, "Bash", "kubectl get secret my-sec -o yaml | sort"],
    [block, "Bash", "kubectl get secret my-sec -o yaml | sudo -u root cat"],
    [block, "Bash", "(kubectl get secret my-sec -o yaml)"],
    [block, "Bash", "{ kubectl get secret my-sec -o yaml; }"],
    [block, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d | tee /tmp/pw | docker login ghcr.io -u user --password-stdin"],
    [block, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d | sudo -u root tee /tmp/pw | docker login ghcr.io -u user --password-stdin"],
    [block, "Bash", "docker login ghcr.io -u user -p \"$(kubectl get secret my-sec -o jsonpath='{.data.pw}' | tee /tmp/pw)\""],
    [block, "Bash", "docker login ghcr.io -u user -p \"it's$(kubectl get secret my-sec -o jsonpath='{.data.pw}' | tee /tmp/pw)\""],
    [block, "Bash", "kubectl get secret my-sec --output=go-template='{{.data.pw}}'"],
    [block, "Bash", "kubectl get secret my-sec -o jsonpath='{.data.pw}' > /tmp/pw"],
    [block, "Bash", "echo \"$(kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d)\""],
    [block, "Bash", "PW=$(kubectl get secret my-sec -o jsonpath='{.data.pw}' | base64 -d); echo \"$PW\""],
    [block, "Bash", "sh -c 'kubectl get secret my-sec -o yaml'"],
  ];

  for (const [want, tool, command] of cases) {
    const res = runNodeHook(commandPolicy, { tool_name: tool, tool_input: { command } });
    assert.equal(res.status, want, `command-policy (${tool}): ${command}\nstderr: ${res.stderr}`);
  }

  // Copilot camelCase payloads (including JSON-encoded toolArgs) and fail-closed checks
  const rawCases = [
    [allow, { toolName: "bash", toolArgs: { command: "aws eks describe-cluster --name prod" } }],
    [block, { toolName: "bash", toolArgs: { command: "aws eks get-token --cluster-name prod" } }],
    [block, { toolName: "bash", toolArgs: JSON.stringify({ command: "aws eks get-token --cluster-name prod" }) }],
    [block, { toolName: "bash", toolArgs: { command: "gh auth token" } }],
    [block, {}],
    [block, "not json"],
  ];
  for (const [want, payload] of rawCases) {
    const res = runNodeHook(commandPolicy, payload);
    assert.equal(res.status, want, `command-policy raw payload: ${JSON.stringify(payload)}`);
  }
});

test("scout-gh-guard hook allows only read-only gh commands", () => {
  const allow = 0;
  const block = 2;

  const cases = [
    [allow, "Read", "anything"],
    [allow, "Bash", "gh repo view owner/repo"],
    [allow, "Bash", "rtk gh repo view owner/repo"],
    [allow, "Bash", "gh repo list owner --limit 10"],
    [allow, "Bash", "gh issue view 12 -R owner/repo"],
    [allow, "Bash", "gh issue list -R owner/repo --state open"],
    [allow, "Bash", "gh pr view 5 -R owner/repo"],
    [allow, "Bash", "gh pr list -R owner/repo --json number,title --jq '.[] | select(.number > 5)'"],
    [allow, "Bash", "gh pr diff 5 -R owner/repo"],
    [allow, "Bash", "gh pr checks 5 -R owner/repo"],
    [allow, "Bash", "gh pr status"],
    [allow, "Bash", "gh release view v1.0.0 -R owner/repo"],
    [allow, "Bash", "gh release list -R owner/repo"],
    [allow, "Bash", "gh run view 123 -R owner/repo"],
    [allow, "Bash", "gh run list -R owner/repo"],
    [allow, "Bash", "gh workflow view ci.yml -R owner/repo"],
    [allow, "Bash", "gh workflow list -R owner/repo"],
    [allow, "Bash", "gh search code 'readOnlyGh' --repo owner/repo"],
    [allow, "Bash", 'gh search repos "opencode" --limit 5'],
    [allow, "Bash", "gh label list -R owner/repo"],
    [allow, "Bash", "gh ruleset list -R owner/repo"],
    [allow, "Bash", "gh ruleset view 1 -R owner/repo"],
    [allow, "Bash", "gh ruleset check main -R owner/repo"],
    [allow, "Bash", "gh api repos/owner/repo/contents/README.md -H 'Accept: application/vnd.github.raw+json'"],
    [allow, "Bash", "rtk gh api repos/owner/repo/commits --jq '.[0].sha'"],
    [allow, "Bash", "gh api repos/o/my-first-repo/contents/file-X.md"],
    [allow, "Bash", "gh api -H 'X-Note: graphql' repos/o/r"],

    // Non-gh and wrappers
    [block, "Bash", "ls"],
    [block, "Bash", "git status"],
    [block, "Bash", "rtk git status"],
    [block, "Bash", "sudo gh repo view owner/repo"],
    [block, "Bash", "env GH_TOKEN=x gh repo view owner/repo"],
    [block, "Bash", "/usr/bin/gh repo view owner/repo"],

    // Pipes, redirections, chaining, expansions
    [block, "Bash", "gh repo view owner/repo > out.txt"],
    [block, "Bash", "gh issue list | head -n 5"],
    [block, "Bash", "gh repo view owner/repo && rm -rf /tmp/x"],
    [block, "Bash", "gh repo view owner/repo; id"],
    [block, "Bash", "gh repo view $(whoami)/repo"],
    [block, "Bash", 'gh repo view "$(whoami)/repo"'],
    [block, "Bash", "gh repo view `whoami`/repo"],
    [block, "Bash", "gh repo view owner/repo\nid"],
    [block, "Bash", "gh api repos/o/r/issues {--method=POST,}"],
    [block, "Bash", "gh api repos/o/r/issues *"],
    [block, "Bash", "gh api repos/o/r/issues ?"],
    [block, "Bash", "gh api repos/o/r/issues [a]"],

    // Mutating, workspace-writing, browser, credential gh commands
    [block, "Bash", "gh auth token"],
    [block, "Bash", "gh auth login"],
    [block, "Bash", "gh repo clone owner/repo"],
    [block, "Bash", "gh repo delete owner/repo"],
    [block, "Bash", "gh pr create --title x"],
    [block, "Bash", "gh pr merge 12"],
    [block, "Bash", "gh pr checkout 12"],
    [block, "Bash", "gh issue create --title x"],
    [block, "Bash", "gh issue comment 12 --body hi"],
    [block, "Bash", "gh release download v1.0.0"],
    [block, "Bash", "gh run download 123"],
    [block, "Bash", "gh workflow run ci.yml"],
    [block, "Bash", "gh secret list"],
    [block, "Bash", "gh variable get FOO"],
    [block, "Bash", "gh extension install foo/bar"],
    [block, "Bash", "gh pr view 12 --web"],
    [block, "Bash", "gh pr view 12 -w"],

    // Mutating / file-reading / bundled flags on gh api
    [block, "Bash", "gh api -X POST repos/o/r/issues"],
    [block, "Bash", "gh api -XPOST repos/o/r/issues"],
    [block, "Bash", "gh api -iX POST repos/o/r/issues"],
    [block, "Bash", "gh api repos/o/r/issues --method POST"],
    [block, "Bash", "gh api repos/o/r/issues --method=DELETE"],
    [block, "Bash", "rtk gh api repos/o/r/issues -X DELETE"],
    [block, "Bash", "gh api repos/o/r/issues/1/comments -f body=hi"],
    [block, "Bash", "gh api -if body=hi repos/o/r/issues/1/comments"],
    [block, "Bash", "gh api repos/o/r/issues/1/comments --raw-field body=hi"],
    [block, "Bash", "gh api gists -F files=@secret.txt"],
    [block, "Bash", "gh api gists --field files=@secret.txt"],
    [block, "Bash", "gh api repos/o/r/rulesets --input ruleset.json"],
    [block, "Bash", "gh api graphql"],
    [block, "Bash", "gh api /graphql"],
    [block, "Bash", "gh api -- graphql"],
  ];

  for (const [want, tool, command] of cases) {
    const res = runNodeHook(scoutGhGuard, { tool_name: tool, tool_input: { command } });
    assert.equal(res.status, want, `scout-gh-guard (${tool}): ${command}\nstderr: ${res.stderr}`);
  }

  for (const payload of [{}, "not json"]) {
    const res = runNodeHook(scoutGhGuard, payload);
    assert.equal(res.status, block);
  }
});
