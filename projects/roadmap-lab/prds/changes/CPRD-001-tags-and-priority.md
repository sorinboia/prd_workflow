# Change PRD: Tags And Priority Filters

## Metadata

- Change PRD ID: `CPRD-001`
- Related Base PRD: `PRD-BASE-001`
- Status: `approved`
- Owner: `orchestrator`
- Created: `2026-03-17`
- Last Updated: `2026-03-17`

## Change Summary

Add optional comma-separated tags and a priority level to roadmap items, then allow filtering by priority and by tag text. This change exercises the workflow path for additive scope after baseline implementation has already started.

## Motivation

- The baseline app can track roadmap items but cannot group or search them.
- The workflow needs a realistic example where a new PRD expands an existing API and UI contract.

## Affected Requirements

- Existing requirement refs: `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-005`
- New requirement refs: `CFR-001`, `CFR-002`, `CFR-003`

## New Or Changed User Stories

### CUS-001: Capture tags and priority

Description: As a builder, I want to add tags and priority to a roadmap item so that I can organize the roadmap more precisely.

Acceptance Criteria:

- [ ] The form accepts optional tags and a priority.
- [ ] New items persist tags and priority through the API.

### CUS-002: Filter by priority and tag

Description: As a builder, I want to filter the roadmap by priority and tag text so that I can focus on a narrower planning slice.

Acceptance Criteria:

- [ ] The UI provides a priority filter.
- [ ] The UI provides a tag search field.
- [ ] Filters update the visible list immediately.

## Functional Changes

- `CFR-001`: The backend must persist `priority` and `tags` for each item.
- `CFR-002`: The frontend must allow creating items with `priority` and `tags`.
- `CFR-003`: The frontend must provide priority and tag filters.

## Impact Analysis

- Impacted tasks: `TASK-001`, `TASK-004`
- Impacted components: `server.js`, `public/index.html`, `public/styles.css`, `public/app.js`
- Migration concerns: Existing stored items may not have `priority` or `tags`; the backend must normalize them safely.

## Non-Goals

- No free-form editing of existing items.
- No full-text search beyond tags.

## Open Questions

- None for the change test.
