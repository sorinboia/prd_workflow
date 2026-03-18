# PRD Workflow

This repository defines a PRD-driven development workflow for multi-agent execution.

The goal is to make work resumable, decomposable, and auditable:

1. Start from a base PRD.
2. Split the PRD into implementation-sized tasks.
3. Assign tasks to agents.
4. Persist agent progress in machine-readable status files.
5. Add later change PRDs without losing the original baseline.
6. Merge approved changes back into the overall project state.

## Core Idea

The system treats documents as distinct layers:

- `base PRD`: the original product definition
- `change PRD`: later feature additions, fixes, or scope changes
- `task manifest`: the decomposed execution plan derived from one PRD
- `task state`: the current status of each task
- `agent state`: the current status of each agent assignment

This separation matters. The PRD is the source of intent. Tasks are the source of execution. State files are the source of truth for resumability.

One practical lesson from the sample run: when tasks are parallel, the task manifest must define interface ownership, not only file ownership. Otherwise two agents can both satisfy their prompts and still produce incompatible results.

Another lesson from the second run: verification needs ordering and state validation. If a check mutates state, do not parallelize it with dependent reads, and validate state artifacts after workers finish before treating them as authoritative.

## Recommended Workflow

1. Create a project folder under `projects/`.
2. Write the initial base PRD in `projects/<project>/prds/base/`.
3. Convert that PRD into a task manifest in `projects/<project>/tasks/`.
4. Create one task state file per task.
5. Assign tasks to agents using the agent assignment template.
6. Require every agent to update its task state and assignment state.
7. When a new PRD arrives, place it in `projects/<project>/prds/changes/`.
8. Decompose the change PRD into new tasks that reference the change PRD and any affected baseline items.
9. When change tasks are accepted, update the canonical project summary.

## Repository Layout

```text
projects/
  <project>/
    project.yaml
    prds/
      base/
      changes/
      merged/
    tasks/
      manifests/
      task-status/
    agents/
      assignments/
      sessions/
    state/
      project-state.json
      decision-log.md
templates/
schemas/
docs/
```

## What Exists In This Repo

- `docs/workflow.md`: lifecycle and operating model
- `templates/`: starter files for PRDs, task manifests, task state, and assignments
- `schemas/task-status.schema.json`: machine-readable task state schema
- `schemas/agent-assignment.schema.json`: machine-readable agent assignment schema
- `AGENTS.md`: rules for agents operating inside this workflow repo
- `src/cli.js`: Node CLI entrypoint for workflow automation
- `prompts/`: versioned prompt templates for LLM-assisted drafting and decomposition
- `docs/codex-cli-playbook.md`: Codex-centered operator playbook

## CLI Automation

Install dependencies:

```bash
npm install
```

Core commands:

```bash
workflow init --slug alpha-lab --name "Alpha Lab" --project-id PROJECT-100
workflow prd draft-base --project-name "Alpha Lab" --brief brief.md
workflow manifest propose --project projects/alpha-lab --prd projects/alpha-lab/prds/base/PRD-BASE-001-alpha-lab.md
workflow manifest apply --project projects/alpha-lab --proposal manifest-proposal.json --file TM-001-base.md
workflow assign create --project projects/alpha-lab --task TASK-001 --assignment-id ASN-001 --agent-id AGENT-001 --agent-role frontend --session-id SESSION-2026-03-18-001
workflow task start --project projects/alpha-lab --task TASK-001
workflow task update --project projects/alpha-lab --task TASK-001 --note "Implemented the shell" --artifact projects/alpha-lab/app/index.html
workflow task complete --project projects/alpha-lab --task TASK-001 --summary "Shell completed and ready for review"
workflow validate --project projects/alpha-lab
workflow state refresh --project projects/alpha-lab
workflow report --project projects/alpha-lab
```

The intended split is:

- `prd draft-base`, `prd draft-change`, `manifest propose`: LLM-assisted prompt generation
- `manifest apply`, `assign create`, task lifecycle commands, `validate`, `state refresh`, `report`: scripted state changes and validation

## Self-Driving Orchestrator

The repo now also includes an approval-gated orchestrator layer. It wraps the low-level CLI commands and keeps its own run state in `agents/sessions/orchestrator-state.json`.

Typical flow:

```bash
workflow orchestrate bootstrap --slug alpha-lab --name "Alpha Lab" --project-id PROJECT-100 --brief brief.md
workflow orchestrate approve-prd --project projects/alpha-lab --prd projects/alpha-lab/prds/base/PRD-BASE-001-alpha-lab.md
workflow orchestrate approve-manifest --project projects/alpha-lab --proposal manifest-proposal.json --manifest-file TM-001-base.md
workflow orchestrate run --project projects/alpha-lab
workflow orchestrate status --project projects/alpha-lab
workflow orchestrate next --project projects/alpha-lab
workflow orchestrate packets --project projects/alpha-lab
workflow orchestrate approve-task --project projects/alpha-lab --task TASK-999
```

Behavior:

- `bootstrap` creates the project if needed and writes a base-PRD prompt artifact for review.
- `approve-prd` records the approved PRD and writes a manifest-proposal prompt artifact.
- `approve-manifest` applies the approved manifest and creates initial assignments.
- `run` dispatches ready tasks into worker packets, waits for worker result files, applies results, retries once on failed or low-confidence output, and refreshes workflow state.
- `approve-task` is used for tasks that intentionally end in `review`.

Worker packets and result files live under `agents/sessions/worker-packets/` and `agents/sessions/worker-results/`.

Codex-centered operation is described in [docs/codex-cli-playbook.md](/mnt/c/Users/boiangiu/Desktop/AI_Projects/PRD_Workflow/docs/codex-cli-playbook.md).

## Suggested First Real Run

Use this repo to model one small project end to end:

1. Write one base PRD.
2. Decompose it into 5-10 tasks.
3. Assign 2-3 tasks to agents.
4. Pause midway and resume from status files.
5. Add one change PRD and observe how it creates additional tasks without rewriting the base PRD.

That will expose the real gaps much faster than trying to design the perfect system up front.
