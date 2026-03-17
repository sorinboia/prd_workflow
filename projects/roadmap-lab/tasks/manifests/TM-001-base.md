# Task Manifest: PRD-BASE-001

## Metadata

- Manifest ID: `TM-001`
- Source PRD: `PRD-BASE-001`
- Generated On: `2026-03-17`
- Status: `completed`

## Interface Contract

The baseline app must keep these stable interfaces:

- API routes: `GET /api/items`, `POST /api/items`
- API item shape: `{ id, title, summary, status, createdAt }`
- HTML form: `#item-form`
- title input: `#item-title`
- summary input: `#item-summary`
- status select: `#item-status`
- status filter: `#filter-status`
- total counter: `#count-total`
- planned counter: `#count-planned`
- active counter: `#count-active`
- done counter: `#count-done`
- item list: `#item-list`
- empty state: `#empty-state`

## Tasks

### TASK-001: Implement the local API and persistence

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-002`, `FR-003`
- Depends On: `none`
- Priority: `1`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/roadmap-lab/app/server.js`
  - `projects/roadmap-lab/app/data/items.json`
- Interface Ownership:
  - `Owns the baseline API routes and baseline item shape.`
- Definition of Done:
  - `GET /api/items` returns persisted items.
  - `POST /api/items` validates and persists baseline item fields.
  - The server also serves the static frontend files.

### TASK-002: Build the frontend shell

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-004`, `FR-005`
- Depends On: `none`
- Priority: `2`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/roadmap-lab/app/public/index.html`
- Interface Ownership:
  - `Owns the frontend DOM structure and required element IDs.`
- Definition of Done:
  - The HTML includes the required form, counters, filters, item list, and empty state.
  - The page loads `styles.css` and `app.js`.

### TASK-003: Style the frontend shell

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-004`, `FR-005`
- Depends On: `TASK-002`
- Priority: `3`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/roadmap-lab/app/public/styles.css`
- Interface Ownership:
  - `Consumes the frontend DOM contract and must not redefine it.`
- Definition of Done:
  - The layout is responsive.
  - List items, counters, filters, and status badges are visually distinct.

### TASK-004: Implement frontend behavior

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-004`, `FR-005`
- Depends On: `TASK-001`, `TASK-002`
- Priority: `4`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/roadmap-lab/app/public/app.js`
- Interface Ownership:
  - `Consumes the API contract from TASK-001 and the DOM contract from TASK-002.`
- Definition of Done:
  - The app fetches items from the API.
  - The form creates items through the API.
  - Counters and status filtering update correctly.

### TASK-005: Document and verify the baseline app

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-002`, `FR-003`, `FR-005`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`, `TASK-004`
- Priority: `5`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/roadmap-lab/app/README.md`
- Interface Ownership:
  - `Consumes the final integrated behavior.`
- Definition of Done:
  - The README explains how to run the server and manually test the app.
  - The QA checklist covers create, filter, reload, and API persistence.
