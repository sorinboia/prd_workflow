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
