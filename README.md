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

## Suggested First Real Run

Use this repo to model one small project end to end:

1. Write one base PRD.
2. Decompose it into 5-10 tasks.
3. Assign 2-3 tasks to agents.
4. Pause midway and resume from status files.
5. Add one change PRD and observe how it creates additional tasks without rewriting the base PRD.

That will expose the real gaps much faster than trying to design the perfect system up front.
