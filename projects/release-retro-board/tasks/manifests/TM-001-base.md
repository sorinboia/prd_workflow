# Task Manifest: PRD-BASE-001

## Metadata

- Manifest ID: `TM-001`
- Source PRD: `PRD-BASE-001`
- Generated On: `2026-03-18`
- Status: `completed`

## Interface Contract

- API routes: `GET /api/items`, `POST /api/items`
- API item shape: `{ id, title, category, status, createdAt }`
- HTML form: `#retro-form`
- title input: `#retro-title`
- category input: `#retro-category`
- status select: `#retro-status`
- status filter: `#filter-status`
- total counter: `#count-total`
- open counter: `#count-open`
- investigate counter: `#count-investigate`
- resolved counter: `#count-resolved`
- item list: `#retro-list`
- empty state: `#empty-state`

## Tasks

### TASK-001: Implement the local API and persistence

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-002`, `FR-003`
- Depends On: `none`
- Priority: `1`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/release-retro-board/app/server.js`
  - `projects/release-retro-board/app/data/items.json`
- Interface Ownership:
  - `Owns the baseline API routes and baseline item shape.`
- Definition of Done:
  - `GET /api/items returns persisted retro items.`
  - `POST /api/items validates and persists title, category, and status.`
  - `The server serves the static frontend files.`
- Deliverables:
  - `projects/release-retro-board/app/server.js`
  - `projects/release-retro-board/app/data/items.json`

### TASK-002: Build the frontend shell

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-002`, `FR-004`, `FR-005`
- Depends On: `none`
- Priority: `2`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/release-retro-board/app/public/index.html`
- Interface Ownership:
  - `Owns the frontend DOM structure and required element IDs.`
- Definition of Done:
  - `The HTML includes the form, counters, filter, item list, and empty state.`
  - `The page loads styles.css and app.js.`
- Deliverables:
  - `projects/release-retro-board/app/public/index.html`

### TASK-003: Style the frontend shell

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-004`, `FR-005`
- Depends On: `TASK-002`
- Priority: `3`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/release-retro-board/app/public/styles.css`
- Interface Ownership:
  - `Consumes the frontend DOM contract and must not redefine it.`
- Definition of Done:
  - `The layout is responsive.`
  - `Counters, form controls, filters, and retro cards are visually distinct.`
- Deliverables:
  - `projects/release-retro-board/app/public/styles.css`

### TASK-004: Implement frontend behavior

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-002`, `FR-004`, `FR-005`
- Depends On: `TASK-001`, `TASK-002`
- Priority: `4`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/release-retro-board/app/public/app.js`
- Interface Ownership:
  - `Consumes the API contract from TASK-001 and the DOM contract from TASK-002.`
- Definition of Done:
  - `The app fetches items from the API.`
  - `The form creates items through the API.`
  - `Counters and status filtering update correctly.`
- Deliverables:
  - `projects/release-retro-board/app/public/app.js`

### TASK-005: Document and verify the baseline app

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-002`, `FR-003`, `FR-006`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`, `TASK-004`
- Priority: `5`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/release-retro-board/app/README.md`
- Interface Ownership:
  - `Consumes the final integrated behavior.`
- Definition of Done:
  - `The README explains how to run the server and verify the app.`
  - `The checklist covers create, filter, reload, and persistence behavior.`
- Deliverables:
  - `projects/release-retro-board/app/README.md`
