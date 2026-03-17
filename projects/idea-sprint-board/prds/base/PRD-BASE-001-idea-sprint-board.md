# PRD: Idea Sprint Board

## Metadata

- PRD ID: `PRD-BASE-001`
- Status: `approved`
- Owner: `orchestrator`
- Created: `2026-03-17`
- Last Updated: `2026-03-17`

## Overview

Idea Sprint Board is a lightweight single-page web app for capturing product ideas, assigning each idea a priority and status, and reviewing the backlog through simple filters. The goal is to validate the PRD workflow using a real but small implementation target that can be completed by multiple agents in parallel.

## Goals

- Allow a user to add an idea with title, summary, priority, and status.
- Persist ideas locally so the board survives page reloads.
- Provide filters for status and priority.
- Show simple summary counts for the current board.

## Non-Goals

- No authentication or multi-user support.
- No backend or remote database.
- No edit history beyond the current local state.

## Users

- Primary user: solo builder testing product ideas
- Secondary user: none

## User Stories

### US-001: Capture a new idea

Description: As a solo builder, I want to add a new idea quickly so that I do not lose it while planning.

Acceptance Criteria:

- [ ] User can enter title, summary, priority, and status.
- [ ] Submitting the form adds the idea to the board immediately.
- [ ] The form resets after a successful submission.

### US-002: Review idea cards

Description: As a solo builder, I want to see each idea as a clear card so that I can review the backlog quickly.

Acceptance Criteria:

- [ ] Each idea renders as a card with title, summary, priority, and status.
- [ ] Cards are visually scannable on desktop and mobile.

### US-003: Filter the board

Description: As a solo builder, I want to filter ideas by status and priority so that I can focus on the next work slice.

Acceptance Criteria:

- [ ] The app provides status and priority filters.
- [ ] The card list updates immediately when filters change.

### US-004: Resume later

Description: As a solo builder, I want ideas to persist across sessions so that I can close the browser and come back later.

Acceptance Criteria:

- [ ] Ideas are stored in `localStorage`.
- [ ] Stored ideas reappear on page load.

## Functional Requirements

- `FR-001`: The app must provide a form with fields for title, summary, priority, and status.
- `FR-002`: The app must render submitted ideas in a board layout.
- `FR-003`: The app must allow filtering by priority and status.
- `FR-004`: The app must display summary counts for total ideas and ideas by status.
- `FR-005`: The app must persist ideas in `localStorage`.

## Constraints

- Must be a static frontend app with no build step.
- Must work by opening `index.html` through a local HTTP server.
- Must be implementable through disjoint agent-owned files.

## Success Metrics

- A new user can add one idea and see it persist after reload.
- A new user can filter the board without reading instructions.

## Open Questions

- None for the dry run.
