# PRD: Roadmap Lab

## Metadata

- PRD ID: `PRD-BASE-001`
- Status: `approved`
- Owner: `orchestrator`
- Created: `2026-03-17`
- Last Updated: `2026-03-17`

## Overview

Roadmap Lab is a small full-stack app for capturing roadmap items, setting a status, and viewing the current plan through a lightweight web interface backed by a local JSON API. The project exists to test the workflow on a dependency chain that includes backend, frontend shell, frontend behavior, and later scope change through a change PRD.

## Goals

- Allow a user to create roadmap items with title, summary, and status.
- Store roadmap items through a local API backed by a JSON file.
- Display summary counts and status filtering in the frontend.
- Keep the app simple enough for parallel agent execution.

## Non-Goals

- No authentication.
- No database server.
- No item deletion or editing in the baseline version.

## Users

- Primary user: solo builder planning feature work
- Secondary user: none

## User Stories

### US-001: Add roadmap items

Description: As a builder, I want to add a roadmap item so that I can track possible work.

Acceptance Criteria:

- [ ] The app provides title, summary, and status fields.
- [ ] Submitting the form persists the item through the API.
- [ ] The item appears in the list after creation.

### US-002: Review roadmap items

Description: As a builder, I want to see roadmap items in a clean list so that I can review current priorities.

Acceptance Criteria:

- [ ] The UI lists roadmap items with title, summary, and status.
- [ ] The UI shows counts for all, planned, active, and done items.

### US-003: Filter by status

Description: As a builder, I want to filter roadmap items by status so that I can focus on one slice of work.

Acceptance Criteria:

- [ ] The UI provides a status filter.
- [ ] The list updates immediately when the filter changes.

## Functional Requirements

- `FR-001`: The frontend must provide a roadmap-item form with title, summary, and status.
- `FR-002`: The backend must expose `GET /api/items` and `POST /api/items`.
- `FR-003`: The backend must persist items to a local JSON file.
- `FR-004`: The frontend must display summary counts by status.
- `FR-005`: The frontend must allow filtering items by status.

## Constraints

- Use only built-in Node modules on the backend.
- Keep frontend static with plain HTML, CSS, and JS.
- Define explicit interface ownership for parallel tasks.

## Success Metrics

- A user can create an item and see it after a page reload.
- A user can filter items without needing documentation.

## Open Questions

- None for the baseline test.
