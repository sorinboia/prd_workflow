# Workflow Specification

## 1. Objective

Create a repeatable system where product intent begins as a PRD, is decomposed into small executable tasks, and is carried out by agents that can pause and resume across sessions without losing state.

## 2. Concepts

### Base PRD

The initial definition of the project. This is the baseline source of scope.

### Change PRD

A later requirement set that modifies or extends the baseline. Change PRDs should be additive and traceable.

### Task Manifest

A PRD-to-task decomposition document. It is the planning layer between requirements and execution.

### Task Status

A machine-readable file for one task. It is the authoritative source for resumability.

### Agent Assignment

A machine-readable record of which agent owns a task, which session last touched it, and whether handoff is required.

## 3. Why Separate These Layers

If you combine intent, execution, and history into one file, the system stops being reliable:

- PRDs become polluted with temporary implementation detail.
- Agents cannot resume cleanly.
- Change requests become hard to audit.
- Parallel work creates ambiguity.

The framework should enforce these distinctions:

- PRD answers: what should exist
- task manifest answers: what needs to be done
- task status answers: what has happened so far
- agent assignment answers: who owns the next move

## 4. Lifecycle

### Stage 1: Define baseline

Write a base PRD with stable requirement IDs.

Output:

- one base PRD file

### Stage 2: Decompose baseline

Translate the base PRD into implementation-sized tasks. Each task should be small enough for one agent to complete or meaningfully advance in one focused session.

Output:

- one task manifest linked to the base PRD
- one task status file per task

### Stage 3: Assign execution

Create an agent assignment record for each active task.

Output:

- one assignment file per active task

### Stage 4: Execute and persist

Agents work task by task and must update durable state before ending the session.

Output:

- updated task status
- updated assignment state
- optional session note

### Stage 5: Integrate and review

Parallel task completion is not the same as system completion. Before declaring a manifest complete, run an integration pass that checks whether each task consumed the agreed interfaces instead of recreating them in parallel.

Output:

- integrated artifacts
- updated task status if coordination fixes were needed
- explicit verification result

Verification should also be lifecycle-aware:

- sequence state-mutating checks instead of parallelizing them
- wait for async UI reload/fetch cycles before reading final state
- inspect persisted artifacts directly when the check depends on them

### Stage 6: Review and merge

When a task is complete, review it and mark the status accordingly. Do not treat implementation as complete until state files reflect that.

### Stage 7: Accept change PRDs

Later PRDs do not replace the baseline. They create delta scope.

Output:

- new change PRD
- new task manifest for that change PRD
- updated project state if accepted

## 5. Design Rules

### Rule A: Stable IDs

All key records need durable identifiers:

- PRDs: `PRD-BASE-001`, `CPRD-001`
- tasks: `TASK-001`
- agents: `AGENT-001`
- sessions: `SESSION-2026-03-17-001`

### Rule B: Small Tasks

Tasks should target one clear deliverable:

- implement one endpoint
- add one schema change
- build one screen
- write one validation flow

Bad task example:

- "Build the whole authentication system"

Better task split:

- add user table
- add session table
- create login API
- create login form
- add logout flow

### Rule C: Resumability Over Elegance

If an agent stops mid-task, another agent should be able to continue from files alone.

That means every task status must answer:

- what was attempted
- what changed
- what remains
- what is blocked
- where to resume

### Rule D: Interface Contracts Need Ownership Boundaries

Stable IDs alone are not enough for parallel UI work. The manifest should also say which layer owns the DOM structure, which layer owns presentation, and which layer is only allowed to bind behavior to existing elements.

Bad contract:

- HTML task owns `index.html`
- JS task uses the same IDs

Better contract:

- HTML task owns DOM structure and required IDs
- CSS task styles that structure
- JS task must not replace the structure and may only bind behavior to the existing contract

### Rule E: Handoffs Should Create New Assignment Records

If a task is blocked and later resumed, preserve the blocked session as its own assignment record and create a new assignment for the resumed session. That keeps ownership and timestamps auditable across sessions.

### Rule F: State Files Need Validation, Not Trust

Machine-readable state files are critical enough that they should be validated after worker completion. A worker can finish the intended code task and still leave behind malformed JSON, stale notes, or inconsistent timestamps.

### Rule G: Change PRDs Are First-Class

Do not collapse new requirements into the original base PRD. Preserve history by keeping change PRDs separate and linked.

## 6. Minimal Data Model

Each task should track at least:

- task ID
- title
- source PRD
- requirement references
- dependencies
- owner agent
- current status
- latest session
- files touched
- blocker list
- next steps

Each assignment should track at least:

- assignment ID
- task ID
- agent ID
- status
- started at
- last updated at
- handoff summary

## 7. Merge Strategy For New PRDs

Use this model:

1. Base PRD remains unchanged.
2. New change PRD is added.
3. Change PRD gets its own task manifest.
4. Completed changes are reflected in `project-state.json`.
5. If needed, create a merged summary document for humans, but preserve the original source PRDs.

This gives you traceability without rewriting history.

## 8. Recommended Next Milestones

The framework is complete enough to start once these are true:

1. The repository layout exists.
2. Templates are stable.
3. One sample project has been run through the workflow.
4. The task decomposition rules are clear enough that separate agents produce similar outputs.
5. The manifest template includes interface ownership rules for parallel tasks.
6. The workflow includes validation of task and assignment state after worker completion.

Automation should come after that:

1. PRD-to-task generation
2. task validation against schema
3. agent status update helpers
4. merged project summary generation
5. ordered verification helpers for mutable workflows

## 9. Automation Layer

The repository now supports a split automation model:

- LLM-assisted prompt generation for:
  - base PRD drafting
  - change PRD drafting
  - PRD-to-manifest decomposition
  - assignment/session summary drafting
- scripted state mutation for:
  - project initialization
  - manifest application
  - assignment creation
  - task lifecycle updates
  - validation
  - project-state rollups

Recommended command flow:

1. `workflow init`
2. `workflow prd draft-base` or `workflow prd draft-change`
3. Review the LLM output and save the approved PRD
4. `workflow manifest propose`
5. Review the LLM JSON proposal
6. `workflow manifest apply`
7. `workflow assign create`
8. Agents run `workflow task start|update|block|handoff|complete`
9. Run `workflow validate` and `workflow state refresh`

## 10. Self-Driving Mode

The self-driving mode is approval-gated:

1. Human supplies the brief.
2. `workflow orchestrate bootstrap` creates the project and writes a PRD prompt artifact.
3. Human approves the PRD and saves it.
4. `workflow orchestrate approve-prd` writes a manifest prompt artifact.
5. Human approves the manifest JSON proposal.
6. `workflow orchestrate approve-manifest` applies the manifest and creates initial assignments.
7. `workflow orchestrate run` dispatches worker packets for runnable tasks.
8. Workers return structured JSON results in the expected result paths.
9. The orchestrator applies those results through the low-level task commands, validates, refreshes state, retries once if needed, and stops at review/final approval gates.

Important orchestrator artifacts:

- `agents/sessions/orchestrator-state.json`: active run status, approvals, retries, and worker tracking
- `agents/sessions/prompts/`: generated approval-gate prompt artifacts
- `agents/sessions/worker-packets/`: task packets and rendered worker prompts
- `agents/sessions/worker-results/`: structured worker result files

For Codex CLI operation, see `docs/codex-cli-playbook.md`.
