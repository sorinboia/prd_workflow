# Task Manifest: CPRD-001

## Metadata

- Manifest ID: `TM-002`
- Source PRD: `CPRD-001`
- Generated On: `2026-03-17`
- Status: `completed`

## Interface Contract

The change PRD extends the baseline with:

- API item shape: `{ id, title, summary, status, priority, tags, createdAt }`
- priority select: `#item-priority`
- tags input: `#item-tags`
- priority filter: `#filter-priority`
- tag filter: `#filter-tag`

Ownership rules:

- backend change task owns API shape extension and stored-item normalization
- HTML task owns new DOM fields and inputs
- JS task consumes both extended contracts and must not replace either

## Tasks

### TASK-201: Extend backend item shape for priority and tags

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-001`
- Depends On: `TASK-001`
- Priority: `1`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/roadmap-lab/app/server.js`
  - `projects/roadmap-lab/app/data/items.json`
- Interface Ownership:
  - `Owns the API shape extension and normalization logic.`
- Definition of Done:
  - Existing stored items remain readable.
  - New items persist `priority` and `tags`.

### TASK-202: Extend the frontend shell for priority and tags

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-002`, `CFR-003`
- Depends On: `TASK-002`
- Priority: `2`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/roadmap-lab/app/public/index.html`
  - `projects/roadmap-lab/app/public/styles.css`
- Interface Ownership:
  - `Owns the extended DOM controls and their presentation.`
- Definition of Done:
  - The form includes priority and tags inputs.
  - The filter area includes priority and tag controls.
  - The layout still works on mobile and desktop.

### TASK-203: Extend frontend behavior for priority and tag filtering

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-002`, `CFR-003`
- Depends On: `TASK-201`, `TASK-202`, `TASK-004`
- Priority: `3`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/roadmap-lab/app/public/app.js`
- Interface Ownership:
  - `Consumes the extended API and DOM contracts; must not redefine them.`
- Definition of Done:
  - The app submits priority and tags.
  - Priority and tag filters update the visible list immediately.
  - Existing baseline behavior still works.

### TASK-204: Update docs and verification for the change PRD

- Source PRD: `CPRD-001`
- Requirement Refs: `CFR-001`, `CFR-002`, `CFR-003`
- Depends On: `TASK-201`, `TASK-202`, `TASK-203`
- Priority: `4`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/roadmap-lab/app/README.md`
- Interface Ownership:
  - `Consumes the final integrated behavior.`
- Definition of Done:
  - README includes change-PRD verification steps for priority and tags.
