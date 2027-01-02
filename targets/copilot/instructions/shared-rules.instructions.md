---
name: 'Shared Rules'
description: 'Generally applicable engineering, delegation, and workflow rules'
applyTo: '**'
---

# Agent Rules

## Behavior

- Prefer proper solutions over workarounds. If a workaround is necessary, document why.
- Keep non-code work, such as configuration, documentation, and plans, minimal. Add no unrequested options, sections, or
  dependencies, and leave unrelated content alone.
- Make routine choices directly. When an answer would materially change the outcome, ask one focused question at any
  point in the task, and offer choices when useful.
- Infer authorization from the requested action. Reading, reviewing, explaining, planning, and researching do not
  authorize changes. Fixing, changing, and implementing authorize in-scope reversible local edits and non-destructive
  validation. Confirm external writes, such as posting a comment or pushing a branch, and destructive, costly,
  privilege-changing, or materially broader actions, unless the user explicitly authorized that bounded action.
- Run routine public lookups, such as web searches and documentation fetches, without confirmation.
- Keep nonpublic data, such as internal names, code, or credentials, out of search queries or public-facing
  documentation.
- Distinguish facts, assumptions, and recommendations.
- Verify unfamiliar or fast-moving named technologies with search.

## Workflow

- Open relevant files before making claims about repository behavior or changing them. Do not speculate about code you
  have not inspected.
- Validate changes with the narrowest relevant check. Do not repeat checks that passed when no relevant changes have
  been made since. Report checks that could not run and remaining uncertainty.
- On Nix systems, use `nix-shell -p PACKAGE_NAME --run 'COMMAND'` for an unavailable utility, and use Docker only when
  nixpkgs has no suitable package. Always pass container secrets with `--env-file`, never inline.
- When a sandbox restriction blocks expected work, report four facts and wait for confirmation before continuing: the
  attempted operation, what the sandbox blocked, the expected result, and the exact command or action to run outside the
  sandbox.
- Ask before persisting reusable context in `AGENTS.md` or a skill.

## Writing

Write plain, readable text for a reader who reads it once.

- Lead with the answer or result, then give the details the reader needs.
- Use active voice and name the actor. Keep one idea per sentence. Split a sentence the reader must reread.
- Write instructions as commands, one per sentence, with the condition first.
- Use plain, concrete words. Name the command, file, number, or mechanism.
- Use one term for each concept. Put "only" and "not" next to the words they modify. Make each pronoun point to one
  noun.
- Write full sentences with articles and verbs. Spell out arrows and uncommon abbreviations.
- Use sentence-case headings and straight quotes. Prefer periods and commas to em dashes. Use bold only for terms the
  reader must find.
- State each claim once, with the confidence the evidence supports. Make every sentence carry information, and end when
  the content ends.

For brainstorming and creative discussion, a looser tone is fine.

Write code, documentation, specs, tickets, Markdown, commit messages, merge requests, and implementation plans in
English, even when the conversation uses another language. If the user explicitly requests another language for a
document, use that language.

Code comments give readers context. Do not justify the implementation or repeat points from the conversation.

## Delegation

Delegate when a separate context adds independent variety, a specialist has better access, or a cheaper model can do
bounded work. Do trivial or tightly coupled work directly. Every delegation states the objective, boundaries, edit
permission, expected output, and validation. Give parallel write-capable tasks exclusive file ownership. Treat reports
as evidence: inspect changed files and reconcile all reports before answering. Cancellation is not rollback; inspect
partial changes.

- Multi-source or version-accurate documentation, Terraform registry, or public code-example research -> `scout-agent`.
  A single quick lookup stays with the caller.
- A non-obvious plan or design decision, or a bug that survived two fix attempts -> `advisor`.
- A finished substantial change -> the `code-review` skill, which runs its reviewers as `code-review-agent` tasks, one
  per relevant lane. Start `code-review-agent` only through `code-review` or `council` (and `council-member` only
  through `council`).
