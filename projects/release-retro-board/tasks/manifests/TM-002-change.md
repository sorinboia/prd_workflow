# Task Manifest: CPRD-001

## Metadata

- Manifest ID: `TM-002`
- Source PRD: `CPRD-001`
- Generated On: `2026-03-18`
- Status: `completed`

## Interface Contract

- API item shape: `{ id, title, category, status, owner, theme, createdAt }`
- owner input: `#retro-owner`
- theme select: `#retro-theme`
- theme filter: `#filter-theme`
- Existing DOM ownership remains with the baseline shell and the change shell task for the new controls.
- JS must consume the extended API and DOM contracts without replacing either.

## Tasks

### TASK-201: Extend backend item shape for owner and theme

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-001`
- Depends On: `TASK-001`
- Priority: `1`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/release-retro-board/app/server.js`
  - `projects/release-retro-board/app/data/items.json`
- Interface Ownership:
  - `Owns the API shape extension and normalization logic.`
- Definition of Done:
  - `Existing stored items remain readable after normalization.`
  - `New items persist owner and theme through the API.`
- Deliverables:
  - `projects/release-retro-board/app/server.js`
  - `projects/release-retro-board/app/data/items.json`

### TASK-202: Extend the frontend shell for owner and theme

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-002`, `CFR-003`
- Depends On: `TASK-002`, `TASK-003`
- Priority: `2`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/release-retro-board/app/public/index.html`
  - `projects/release-retro-board/app/public/styles.css`
- Interface Ownership:
  - `Owns the new owner and theme controls plus their presentation.`
- Definition of Done:
  - `The form includes owner and theme inputs.`
  - `The filter area includes a theme filter.`
  - `The layout remains usable on mobile and desktop.`
- Deliverables:
  - `projects/release-retro-board/app/public/index.html`
  - `projects/release-retro-board/app/public/styles.css`

### TASK-203: Extend frontend behavior for owner and theme rendering

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-002`, `CFR-003`
- Depends On: `TASK-201`, `TASK-202`, `TASK-004`
- Priority: `3`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/release-retro-board/app/public/app.js`
- Interface Ownership:
  - `Consumes the extended API and DOM contracts without redefining them.`
- Definition of Done:
  - `The app submits owner and theme for new items.`
  - `Rendered items show owner and theme.`
  - `The theme filter updates the visible list immediately.`
- Deliverables:
  - `projects/release-retro-board/app/public/app.js`

### TASK-204: Update docs and verification for the change PRD

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-001`, `CFR-002`, `CFR-003`
- Depends On: `TASK-201`, `TASK-202`, `TASK-203`
- Priority: `4`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/release-retro-board/app/README.md`
- Interface Ownership:
  - `Consumes the final changed behavior.`
- Definition of Done:
  - `README includes owner and theme verification steps.`
  - `README reflects the final extended API and UI behavior.`
- Deliverables:
  - `projects/release-retro-board/app/README.md`
