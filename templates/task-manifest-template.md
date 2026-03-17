# Task Manifest: <Derived From PRD ID>

## Metadata

- Manifest ID: `TM-001`
- Source PRD: `PRD-BASE-001`
- Generated On: `<YYYY-MM-DD>`
- Status: `draft`

## Decomposition Rules

- Each task must be independently understandable.
- Each task must reference source requirement IDs.
- Each task must include dependencies.
- Each task should be small enough for one focused implementation session.

## Interface Contract

When tasks touch the same feature area in parallel, define:

- stable IDs, class names, or API shapes
- which task owns the interface structure
- which task may only consume that interface
- which task, if any, may change the contract

## Tasks

### TASK-001: <Task Title>

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-001`
- Depends On: `none`
- Priority: `1`
- Suggested Owner Type: `planner | backend | frontend | infra | reviewer`
- Interface Ownership: `owns the contract | consumes the contract | may update the contract`
- Definition of Done:
  - `<done condition>`
  - `<done condition>`
- Deliverables:
  - `<artifact>`
  - `<artifact>`

### TASK-002: <Task Title>

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `FR-002`
- Depends On: `TASK-001`
- Priority: `2`
- Suggested Owner Type: `backend`
- Interface Ownership: `consumes the contract`
- Definition of Done:
  - `<done condition>`
- Deliverables:
  - `<artifact>`
