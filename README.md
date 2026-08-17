# Healing App (App 2)

App 2 watches `app1/logs/app.log`, detects application errors (those with `stack`), locates the offending file, asks an LLM for a minimal unified diff, validates with `tsc --noEmit`, and opens a draft PR. This repository contains skeleton implementations following the provided tech spec.

Run:

```bash
cd healing-app
npm install
npm run dev
```

Configure `.env` from `.env.example` first.


---

# Self-Healing Assistant — Engineering Decisions and How It Works

This document explains the two-app system we built: **buggy-app** (App 1, the service that fails) and **healing-app** (App 2, the assistant that watches logs, proposes a fix, and opens a draft PR). It is written for anyone joining the project — interviewers, reviewers, or future maintainers — and records both the intended design and what we learned while running it for real.

There is **no dashboard**. Evidence of a run is the healing-app console plus one JSON file per defect under `healing-app/runs/`.

---

## 1. What we set out to build

Two long-running Node processes on one machine:

| App | Role |
|---|---|
| **buggy-app** | Express + TypeScript service with seeded bugs. Logs every request and every thrown error as NDJSON to `buggy-app/logs/app.log`. |
| **healing-app** | Tails that log, decides which lines are real defects, locates the source file from the stack, asks an LLM for a minimal unified diff, typechecks it, asks a second LLM to approve or reject, then commits, pushes, and opens a **draft** GitHub PR. |

A human always reviews and merges. App 2 never auto-merges.

We deliberately did **not** build an agentic tool-calling loop (ReAct, “explore the repo”). The stack trace already names the file and line. A fixed pipeline is cheaper, faster, and easier to demo and debug.

---

## 2. App 1 — how the service produces signal

### 2.1 One log file, structured JSON

Winston writes **one** file, `logs/app.log`, one JSON object per line (NDJSON). Console output is human-readable; the file is machine-readable.

Each request gets a `requestId`. Errors from the global handler include `level`, `message`, `route`, `requestId`, `timestamp`, and `stack`. That `stack` field is the contract App 2 depends on.

### 2.2 Not every `error` line is a bug worth healing

This was an explicit product decision.

- **Application defects** go through the Express error handler and include a **stack** (for example `TypeError` on `user.address.city`, or `items.map` on undefined).
- **Validation failures** (express-validator, e.g. `GET /orders/abc/average` → `id must be numeric`) are also logged at `error` level, but **without a stack**. They are bad input, not a code defect.

App 2 only starts a pipeline when `level === "error"` **and** `stack` is non-empty. In the demo log, `/orders/abc/average` produced an error line and **no** `runs/*.json` file. That is correct.

### 2.3 Seeded defects (the demo surface)

Typical routes used in the demo:

| Route | What happens |
|---|---|
| `GET /users/0/profile` | User `0` has no `address`; `user.address!.city` throws. |
| `GET /users/3/profile` | Unknown user; service throws `User not found` (intentional 404-style behavior). |
| `GET /orders/0/average` | Order `0` has empty `items`; service throws. |
| `GET /orders/abc/average` | Validation only — no stack. |
| `GET /external/items` | Upstream payload has no `data.items`; `.map` throws. |

---

## 3. App 2 — design components

Modules map 1:1 to pipeline stages. In production each box could be a Lambda / Step Functions task; locally they are in-process functions.

```
app.log
  → LogWatcher (byte cursor)
  → ErrorParser (level + stack)
  → ErrorSignature (hash)
  → RunStore (skip if already terminal)
  → SourceLocator (first in-repo frame)
  → Generator LLM (unified diff)
  → Patch applier (scratch copy)
  → tsc --noEmit (deterministic gate)
  → Reviewer LLM (approve / reject JSON)
  → Apply to real file → git branch + commit + push
  → GitHub draft PR
```

### 3.1 Log watcher and persisted cursor

The watcher tails `app.log` from a **byte offset** stored in `healing-app/cursor.json` (`offset` + `updatedAt`).

Why not “remember the last line in memory”? If App 2 crashes or is restarted, lines written while it was down must still be processed. Seeking to a persisted offset does that.

If App 1 restarts and truncates the log, the file can become **smaller** than the stored offset. We then reset the cursor to `0` and re-read. That matches log rotation.

**What we learned:** `fs.watch` on macOS often does **not** fire when Winston appends to an already-open file. Early on, new errors only showed up after restarting App 2. We added **polling** (`setInterval` + `fs.watchFile` on size) so tails are near real-time. Incomplete last lines are kept in an in-memory leftover buffer so we do not skip a JSON object split across two reads.

### 3.2 Detector: parse, then hash

`errorParser` JSON-parses each line. Invalid JSON is skipped. Info lines are skipped. Errors without `stack` are skipped.

`errorSignature` builds a stable id:

```
sha256(errorMessage + "|" + first in-repo stack frame).hex.slice(0, 10)
```

Examples from this demo:

| Signature | Message | First frame (conceptually) |
|---|---|---|
| `a0dc06657f` | Cannot read properties of undefined (reading 'city') | `users.service.ts` |
| `27a0ede83f` | User not found | `users.service.ts` (different line) |
| `d00170ebd7` | Cannot compute average for order 0: no items | `orders.service.ts` |
| `dac99eb21f` | Cannot read properties of undefined (reading 'map') | `external.routes.ts` |

Same bug thrown 50 times → **one** signature → **one** pipeline → **one** PR. Hitting `/users/0/profile` twice does not open two PRs.

The hash is short (10 hex chars) so branch names (`fix/<signature>-<timestamp>`) and filenames stay readable. Collision risk is acceptable for a single-service PoC.

### 3.3 Run store (files today, a database tomorrow)

Each signature gets `healing-app/runs/<signature>.json`, updated on **every state transition**. That file is:

- crash-recovery source of truth
- demo evidence (open it and narrate the stages)
- the de-dupe record: if status is `PR_OPENED` or `FAILED`, later identical errors are **skipped**

**Production mapping:** this is a row in Postgres / DynamoDB keyed by `signature`, with `status`, `history[]`, `generated_diff`, `review_result`, `pr_url`. The `runs/` folder is the same model without standing up a database for a one-day build. Cursor offset would be a single `pipeline_cursor` row (or a Kinesis / CloudWatch sequence number).

### 3.4 Source locator

The stack is walked for the first frame inside App 1 (`APP1_REPO_PATH` or `/src/`). That file is read in full (with line numbers) and passed to the generator. Single-file fixes only; multi-file bugs are out of scope.

### 3.5 Generator (LLM role 1)

Prompt asks for **only** a unified diff (`---` / `+++` / `@@` hunks), smallest change, exact context matching the file. No markdown fences, no explanation.

We use the Anthropic API (`@anthropic-ai/sdk`) with a model id from env (default Haiku-class). A claude.ai chat subscription is **not** an API.

**What we learned:** models still wrap output in ` ```diff ` and invent wrong hunk headers if they only see a 10-line snippet. We now send the **full numbered file**, strip fences in `AiClient`, and apply hunks mechanically. If the diff does not apply, that attempt fails (or retries once) instead of silently appending lines.

### 3.6 Deterministic validator (not an LLM)

Before any review spend:

1. Apply the diff in memory / to a `.scratch` copy.
2. Temporarily swap the patched content into the real path.
3. Run `tsc --noEmit` in App 1.
4. Always restore the original file if validation or review later fails.

Compile is cheap. There is no point asking a reviewer to judge a patch that does not typecheck. `tsc` runs on the **patched** content, not the untouched tree (an early bug made every no-op “compile”).

### 3.7 Reviewer (LLM role 2) — the PR gate

The reviewer is **blind** to the generator’s reasoning. It sees:

- original error + route
- the unified diff
- the **actual patched file contents**

It must return JSON only:

```json
{ "approved": true, "comments": "...", "riskLevel": "low" | "medium" | "high" }
```

**A PR is created only if `approved === true`** (and compile already passed). Reviewer comments are copied into the PR body so a human sees the second opinion.

This is the decision component the user asked about: generator proposes, validator proves it compiles, reviewer decides whether we are allowed to touch git.

We also parse JSON out of accidental markdown fences so a well-formed verdict is not thrown away.

### 3.8 Retry budget

Hard cap: at most **two generate attempts** per signature (generate → validate/review → one combined retry with compiler or reviewer feedback). No unbounded loop. If it still fails → `FAILED` and stop.

### 3.9 Git and GitHub

Only after apply + approval:

1. Checkout `main` (so we do not stack fixes on a previous fix branch).
2. Create `fix/<signature>-<timestamp>`.
3. Commit **only** the patched source file (not `.scratch` files).
4. **Push** the branch to `origin`.
5. Open a **draft** PR against `main` via Octokit.

Scratch files are gitignored in App 1.

---

## 4. State machine

```
DETECTED → LOCATING → GENERATING → VALIDATING → REVIEWING
                                              ↘ retry generate (max 1 extra)
                         → APPLIED → COMMITTED → PR_OPENED
                         → FAILED (terminal, from any stage)
```

`PR_OPENED` and `FAILED` are terminal. Mid-flight crash: on restart we treat a non-terminal signature as a fresh run from `DETECTED` (simple and correct for PoC; true stage resume is future work).

---

## 5. GitHub auth — what actually happened

The spec called for a PAT with **`repo` scope**. We first used a **fine-grained** token (`github_pat_…`).

The AI path could still succeed: locate → generate → validate → review → apply → local commit. Creating the PR then failed:

```
POST /repos/rajdeepp26/buggy-app/pulls → 403
Resource not accessible by personal access token
```

The token authenticated but did not have **Pull requests: Read and write** (and we also were not pushing the branch before calling the PR API). Fine-grained tokens are easy to under-permission.

We then switched to a **classic** PAT (`ghp_…`) with the **`repo`** scope, and we **push the new branch with the fix before** `pulls.create`. After that, draft PRs opened successfully:

- [PR #1](https://github.com/rajdeepp26/buggy-app/pull/1) — `a0dc06657f` (users profile / missing `address`)
- [PR #2](https://github.com/rajdeepp26/buggy-app/pull/2) — `dac99eb21f` (external items `.map`)

Fine-grained tokens can work if Contents **and** Pull requests are both read/write on that one repo. Classic `repo` was the reliable demo choice.

---

## 6. What the last demo log actually did

From `buggy-app/logs/app.log` and `healing-app/runs/` (one file per unique healable signature):

| Log event | Healable? | Run file | Outcome |
|---|---|---|---|
| Startup / incoming requests | No | — | Ignored (`level` is not `error`, or no stack) |
| `/users/0/profile` city TypeError | Yes | `a0dc06657f.json` | **PR_OPENED** — [pull/1](https://github.com/rajdeepp26/buggy-app/pull/1). Diff: `address!.city` → `address?.city`. Reviewer approved, `riskLevel: low`. |
| `/orders/abc/average` `id must be numeric` | No | none | Validation error, no stack. |
| `/users/3/profile` `User not found` | Yes (has stack) | `27a0ede83f.json` | **FAILED**. Reviewer **rejected** adding a fake user `'3'` / mutating seed data — that is not a code defect, it is missing data. Retry produced invalid TypeScript (`TS1005`). `validation_failed_after_retry`. **No PR.** |
| `/orders/0/average` empty items | Yes | `d00170ebd7.json` | **FAILED**. First review rejected a “mask the bug” style change; retry diff did not apply (`diff_did_not_apply`). **No PR.** |
| `/external/items` `.map` on undefined | Yes | `dac99eb21f.json` | **PR_OPENED** — [pull/2](https://github.com/rajdeepp26/buggy-app/pull/2). Optional chaining + `\|\| []`. First generate failed to apply; retry compiled; reviewer approved. |

Four error lines with stacks → four run files. Two PRs. Two explicit refusals. That is the system working: **the reviewer is allowed to say no.**

---

## 7. Why a PR is or is not created (decision path)

```
New log line
  if not JSON / not error / no stack     → drop
  if signature already PR_OPENED|FAILED  → skip (de-dupe)
  locate file                            → FAILED unresolvable_source
  generate unified diff
  apply diff                             → retry or FAILED diff_did_not_apply
  tsc --noEmit                           → retry or FAILED validation_failed_*
  reviewer JSON                          → if approved false: retry or FAILED review_rejected_*
  write real file, commit, push, draft PR → PR_OPENED
  GitHub API error                       → FAILED github_api_error
```

Nothing is written to App 1’s real source, committed, or pushed unless **validate passed** and **reviewer.approved === true**.

---

## 8. How this would look in production

| PoC | Production analogue |
|---|---|
| Tail `app.log` + `cursor.json` | CloudWatch Logs subscription / metric filter on `level=error`, or a log shipper into a queue. Cursor = stream sequence number. |
| `runs/<signature>.json` | DynamoDB / Postgres table `healing_runs` keyed by signature. |
| In-process functions | Step Functions: Detect → Locate → Generate → Validate → Review → Git → PR. Each state writes the run row first. |
| Anthropic API from a laptop | Same API from a locked-down role; secrets in a manager, not `.env`. |
| Classic PAT | GitHub App installed on the repo (installation token, least privilege, no long-lived user PAT). |
| `tsc --noEmit` locally | CI job or ephemeral container clone. |
| Draft PR + human merge | Unchanged — never auto-merge LLM patches. |

The state machine is already shaped like Step Functions. The JSON run record is already the execution history.

---

## 9. Out of scope (on purpose)

- Multi-file / cross-service fixes  
- A frontend  
- True resume from mid-stage (we re-run the signature)  
- Agentic exploration  
- Auto-merge  

---

## 10. How to run the demo

1. Start App 1: `cd buggy-app && npm run start`  
2. Start App 2: `cd healing-app && npm run start` (`.env`: `ANTHROPIC_API_KEY`, classic `GITHUB_TOKEN` with `repo`, `GITHUB_OWNER`, `GITHUB_REPO`, paths to App 1 and `app.log`)  
3. Hit a seeded bug, e.g. `GET http://localhost:3000/users/0/profile`  
4. Watch the healing-app console and `healing-app/runs/<signature>.json`  
5. Open the draft PR on GitHub  

If you re-trigger the same bug after `PR_OPENED` or `FAILED`, App 2 will log `skip` until that run file is removed (or the signature changes).

---

## 11. Takeaways

- **Logs are the API** between the broken service and the healer. Stack vs no-stack is how we separate defects from validation.  
- **Hash(message + top frame)** is how we de-dupe.  
- **Generator proposes; `tsc` gates; reviewer decides; git only after yes.**  
- **Persisted cursor + persisted run** give restart safety without a database; a database is the same schema.  
- **Fine-grained PATs failed PR creation with 403** until we used classic `repo` tokens and **pushed the fix branch** before opening the PR.  
- Failed runs (`User not found`, empty-order average) are as important as the two successful PRs: they show the assistant will not open a PR for a patch the reviewer does not trust.
