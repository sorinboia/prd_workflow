# AGENTS.md

This repository is a workflow framework, not a product application. Agents working here must preserve document structure and state integrity.

## Primary Rule

Do not treat markdown files as the source of execution state when a JSON or YAML state file exists for the same concept.

Use this order of truth:

1. `task-status/*.json`
2. `agents/assignments/*.yaml`
3. `state/project-state.json`
4. PRD markdown files
5. Human notes and discussion

## Operating Model

- A `base PRD` defines the initial product or system.
- A `change PRD` defines later scope additions, fixes, or changes.
- A `task manifest` is derived from a single PRD.
- A `task status` file tracks execution state for one task.
- An `agent assignment` file tracks who owns a task in the current or past session.

Agents must keep those artifacts separate. Do not merge execution detail into PRD files.

## Interface Contracts

If multiple agents work on the same feature area in parallel, the manifest must define not only stable IDs and file ownership but also interface ownership.

Example:

- HTML task owns DOM structure.
- CSS task styles the existing structure.
- JS task binds behavior to existing nodes and must not replace the owned DOM unless the manifest explicitly permits it.

When that boundary is missing, integration risk is high even if every agent stayed inside its file.

## Verification Discipline

Do not run state-mutating verification steps in parallel with dependent reads.

Examples:

- Do not run `POST` and dependent `GET` checks in parallel and treat the result as authoritative.
- Do not read final UI state immediately after reload if the page still needs to fetch data.

Verification for mutable flows should be ordered and should wait for the relevant lifecycle step to settle.

## State Validation

After a worker updates machine-readable state, validate the result before sign-off if a schema exists.

Minimum checks:

- file parses successfully
- required fields still exist
- timestamps do not move backwards across handoffs
- assignment transitions are coherent

If a handoff resumes later work, prefer a new assignment record for the resumed session rather than silently overwriting the previous assignment.

## Required Behavior For Task Work

When an agent starts a task, it must:

1. Read the relevant PRD.
2. Read the task manifest entry.
3. Read the existing task status file if present.
4. Read the agent assignment file if present.
5. Update status files before finishing the session.

## Required Task Status Updates

Every meaningful task session should update:

- `status`
- `updated_at`
- `agent_id`
- `session_id`
- `progress_notes`
- `artifacts_changed`
- `next_steps`
- `blocked_by`, if blocked

If the task owner is expected to maintain its own state file, say that explicitly in the assignment constraints. Do not assume it is implied.

## Status Values

Allowed task status values:

- `todo`
- `ready`
- `in_progress`
- `blocked`
- `review`
- `done`
- `cancelled`

Allowed assignment status values:

- `unassigned`
- `assigned`
- `active`
- `handoff_needed`
- `completed`
- `abandoned`

## Constraints

- Keep files machine-readable where templates exist.
- Use stable IDs such as `PRD-BASE-001`, `CPRD-003`, `TASK-014`, `AGENT-002`.
- Never delete historical status information without explicit instruction.
- Prefer append-only notes for session history.
- If a PRD changes task scope, create or update task artifacts explicitly instead of silently interpreting around the old scope.

## When Adding Change PRDs

Agents must not rewrite the original base PRD. Instead:

1. Add a new change PRD under `prds/changes/`.
2. Create a new task manifest for that change PRD.
3. Reference impacted existing tasks or requirements.
4. Update `state/project-state.json` once the change is accepted.

## Output Standard

When completing workflow setup or task planning work, prefer:

- markdown for human-readable specs
- JSON for task state
- YAML for assignment metadata

If you introduce a new file type, document why it is needed.

## Current Status

The repository now has three layers:

1. A low-level workflow CLI under `src/`
2. An approval-gated orchestrator under `workflow orchestrate ...`
3. A Codex-centered operator flow documented in `docs/codex-cli-playbook.md`

What is already implemented:

- project bootstrap
- PRD prompt generation
- manifest prompt generation
- manifest application into task-status files
- assignment creation
- task lifecycle updates
- validation and project-state refresh
- orchestrator run state in `agents/sessions/orchestrator-state.json`
- worker packet generation in `agents/sessions/worker-packets/`
- worker result ingestion from `agents/sessions/worker-results/`
- worker-result schema validation before orchestrator consumption
- Codex helper commands:
  - `workflow orchestrate next`
  - `workflow orchestrate approvals`
  - `workflow orchestrate packets`
  - `workflow orchestrate packet`
  - `workflow orchestrate results`

What is the intended current operating model:

- The main Codex session is the operator.
- Codex runs `workflow orchestrate ...` commands.
- Codex reviews PRD and manifest approval artifacts.
- Codex spawns worker sub-agents from packet files.
- Worker sub-agents do task work and return brokered JSON only.
- The orchestrator remains the only workflow-state mutator.

Important current rule for worker agents:

- Do not run `workflow task ...` from worker sub-agents in the Codex-centered flow.
- Worker sub-agents should read the packet, perform the task, and return valid worker-result JSON only.

Important current gap:

- The repo is ready for Codex-operated end-to-end use.
- The repo is not yet a fully autonomous Codex runtime bridge.
- In practice this means the main Codex session still has to:
  - inspect `workflow orchestrate next`
  - spawn sub-agents for pending packets
  - collect their JSON
  - write result files
  - rerun `workflow orchestrate run`

If a new session starts on this repository, read these first:

1. `AGENTS.md`
2. `README.md`
3. `docs/workflow.md`
4. `docs/codex-cli-playbook.md`

If resuming active work, also inspect:

1. `agents/sessions/orchestrator-state.json`
2. `agents/sessions/worker-packets/`
3. `agents/sessions/worker-results/`
4. the relevant `tasks/task-status/*.json`

## Development Session Resume

This section is for resuming work on the workflow framework itself, not for running a project inside the framework.

What was added in the current Codex development session:

- Node CLI automation via `package.json` and `src/`
- low-level workflow commands for setup, status mutation, validation, and reporting
- approval-gated orchestrator commands under `workflow orchestrate ...`
- Codex-centered operator helpers:
  - `workflow orchestrate next`
  - `workflow orchestrate approvals`
  - `workflow orchestrate packets`
  - `workflow orchestrate packet`
  - `workflow orchestrate results`
- worker-result schema and template
- worker prompts including Codex-specific worker prompting
- documentation updates in `README.md`, `docs/workflow.md`, and `docs/codex-cli-playbook.md`
- automated tests in `tests/workflow.test.js`

What was verified during this session:

- `npm test`
- `node ./src/cli.js validate --all`

Important implementation facts for the next Codex development session:

- The repo is now ready for Codex-operated end-to-end usage.
- The remaining gap is not the workflow state machine; it is the Codex runtime bridge.
- Today, the main Codex session still has to manually:
  - read pending packets
  - spawn worker sub-agents
  - collect worker JSON
  - write result files
  - rerun orchestrator commands

Most likely next engineering steps if work continues:

1. Add a repo-level resume helper for framework development if needed.
2. Decide whether to keep the Codex bridge as:
   - a documented operator loop only, or
   - a deeper Codex-native automation pattern handled by the main session.
3. If deeper Codex-native automation is desired, build the next layer around:
   - packet discovery
   - sub-agent dispatch conventions
   - result-file writing conventions
   - repeatable operator prompts/macros

When resuming development on this repo, inspect these first:

1. `AGENTS.md`
2. `README.md`
3. `docs/workflow.md`
4. `docs/codex-cli-playbook.md`
5. `src/index.js`
6. `src/orchestrator.js`
7. `tests/workflow.test.js`
