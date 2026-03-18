You are generating a task manifest from a PRD for a resumable multi-agent workflow.

Goal:
Break the PRD into implementation-sized tasks that can be assigned to separate agents without ambiguity.

Rules:
- Preserve product scope from the PRD. Do not invent features.
- Prefer tasks that one agent can complete or advance in one focused session.
- Every task must reference requirement IDs from the PRD.
- Every task must include dependencies.
- If tasks touch the same feature area, define interface ownership and ownership boundaries.
- Distinguish owners of structure/contracts from tasks that only consume them.
- Include owned files when they can be reasonably inferred.
- Output JSON only.

Return JSON with this shape:
{
  "manifest_id": "TM-001",
  "source_prd_id": "PRD-BASE-001",
  "generated_on": "YYYY-MM-DD",
  "status": "draft",
  "interface_contract": ["..."],
  "tasks": [
    {
      "task_id": "TASK-001",
      "title": "Short title",
      "requirement_refs": ["FR-001"],
      "dependencies": [],
      "priority": 1,
      "suggested_owner_type": "frontend",
      "owned_files": ["projects/example/app/index.html"],
      "interface_ownership": "Owns the DOM structure contract.",
      "definition_of_done": ["..."],
      "deliverables": ["..."]
    }
  ]
}

Project slug:
release-retro-board

Known app path:
projects/release-retro-board/app

Existing manifests summary:
None provided.

PRD content:
# PRD: Release Retro Board

## Metadata

- PRD ID: `PRD-BASE-001`
- Status: `approved`
- Owner: `codex-operator`
- Created: `2026-03-18`
- Last Updated: `2026-03-18`

## Overview

Release Retro Board is a small local web application used to capture post-release retro items in one place. It exists to exercise this repository's PRD workflow end to end with a realistic but contained backend-plus-frontend app.

The application should let a team record retro items after a release, review the current list, and filter the visible items by status. The implementation is intentionally simple so the workflow remains the focus: a local Node server, persisted JSON data, a browser UI, and a README that documents how to run and verify the app.

## Goals

- Provide a realistic sample project that can be decomposed into backend, frontend, behavior, and review tasks.
- Support a complete baseline flow for creating and reviewing release retro items through a local API and browser UI.
- Produce durable workflow artifacts that demonstrate resumability, task ownership, validation, and review.

## Non-Goals

- Multi-user authentication or remote hosting.
- Rich text editing, attachments, or production-grade access control.

## Users

- Primary user: `release manager running a local retro session`
- Secondary user: `developer or reviewer validating the sample workflow run`

## User Stories

### US-001: Capture a retro item

Description: As a `release manager`, I want to add a retro item with a title, category, and status so that I can record an observation from the latest release.

Acceptance Criteria:

- [ ] The UI includes a form for entering a retro item's title, category, and status.
- [ ] Submitting the form persists the item through the local API and updates the visible list.

### US-002: Review current retro items

Description: As a `release manager`, I want to view all recorded retro items so that I can understand the current release retrospective at a glance.

Acceptance Criteria:

- [ ] The UI renders the persisted retro items from the local API.
- [ ] Each rendered item shows its title, category, and status.

### US-003: Filter by status

Description: As a `release manager`, I want to filter retro items by status so that I can focus on open or resolved follow-ups.

Acceptance Criteria:

- [ ] The UI provides a status filter with an all-items option.
- [ ] Changing the filter updates the visible items and summary counters without reloading the page.

### US-004: Run and verify locally

Description: As a `reviewer`, I want clear run and verification steps so that I can confirm the sample project actually satisfies the baseline PRD.

Acceptance Criteria:

- [ ] The project includes a README with local run steps.
- [ ] The README includes a manual verification checklist for create, filter, and persistence flows.

## Functional Requirements

- `FR-001`: The system must provide a local HTTP API that returns persisted retro items.
- `FR-002`: The system must allow a user to create a new retro item through the browser UI and persist it through the API.
- `FR-003`: The system must persist retro items in a local JSON data file so items remain available after a reload or server restart.
- `FR-004`: The browser UI must render the current retro items and display summary counters by status.
- `FR-005`: The browser UI must let the user filter visible retro items by status.
- `FR-006`: The project must include documentation for running the app and verifying the baseline behaviors.

## Constraints

- The sample app must run locally with the repository's existing Node-based tooling.
- The implementation should remain simple enough to serve primarily as a workflow-framework test project.
- Workflow state must remain in machine-readable workflow files rather than being embedded in PRD markdown.

## Success Metrics

- A new operator can run the project locally from the README without reverse-engineering the implementation.
- The full baseline workflow can be executed with durable task state, assignments, and review artifacts.
- The app supports verified create, filter, and persistence behavior on a local machine.

## Open Questions

- None for the baseline PRD. Future metadata fields should arrive through a change PRD rather than by editing this base scope.

