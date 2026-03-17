# Task Manifest: PRD-BASE-001

## Metadata

- Manifest ID: `TM-001`
- Source PRD: `PRD-BASE-001`
- Generated On: `2026-03-17`
- Status: `active`

## Interface Contract

The app must use these stable hooks so parallel work remains compatible:

- form: `#idea-form`
- title input: `#idea-title`
- summary input: `#idea-summary`
- priority select: `#idea-priority`
- status select: `#idea-status`
- total counter: `#total-count`
- planned counter: `#planned-count`
- active counter: `#active-count`
- done counter: `#done-count`
- status filter: `#filter-status`
- priority filter: `#filter-priority`
- card list container: `#idea-list`
- empty state: `#empty-state`

## Tasks

### TASK-001: Build the application shell

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-002`, `FR-004`
- Depends On: `none`
- Priority: `1`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/idea-sprint-board/app/index.html`
- Definition of Done:
  - Create the single-page HTML structure for the app.
  - Include all IDs from the interface contract.
  - Load `styles.css` and `app.js`.

### TASK-002: Create responsive styling

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-002`, `FR-004`
- Depends On: `TASK-001`
- Priority: `2`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/idea-sprint-board/app/styles.css`
- Definition of Done:
  - Style the shell, form, summary, filters, and cards.
  - Support desktop and mobile layouts.
  - Include styles for priority and status badges.

### TASK-003: Implement board behavior and persistence

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-003`, `FR-004`, `FR-005`
- Depends On: `TASK-001`
- Priority: `3`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/idea-sprint-board/app/app.js`
- Definition of Done:
  - Handle idea creation, rendering, filters, and summary counts.
  - Persist the idea list in `localStorage`.
  - Show an empty state when no ideas match.

### TASK-004: Document and verify the sample app

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`, `FR-003`, `FR-005`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`
- Priority: `4`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/idea-sprint-board/app/README.md`
- Definition of Done:
  - Document how to run and manually test the app.
  - Record a concise QA checklist aligned to the PRD.
