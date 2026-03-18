# Change PRD: Owner And Theme Metadata

## Metadata

- Change PRD ID: `CPRD-001`
- Related Base PRD: `PRD-BASE-001`
- Status: `approved`
- Owner: `codex-operator`
- Created: `2026-03-18`
- Last Updated: `2026-03-18`

## Change Summary

The baseline app captures title, category, and status, but the retro board needs two more fields to be useful in a release follow-up session: a visible owner and a theme. This is a real scope addition and should be tracked as a change PRD rather than silently folded into the baseline.

## Motivation

- Teams need to see who owns a follow-up item after the release retro.
- Teams often want to group items by a consistent theme such as process, tooling, or communication.

## Affected Requirements

- Existing requirement refs: `FR-001`, `FR-002`, `FR-003`, `FR-004`, `FR-005`, `FR-006`
- New requirement refs: `CFR-001`, `CFR-002`, `CFR-003`

## New Or Changed User Stories

### CUS-001: Assign an owner to a retro item

Description: As a `release manager`, I want to record who owns a retro follow-up so that the team can see who should respond to it.

Acceptance Criteria:

- [ ] The form accepts an owner for new retro items.
- [ ] The owner is shown when items are rendered in the board.

### CUS-002: Track and filter themes

Description: As a `release manager`, I want to classify retro items by theme and filter them so that I can focus on one class of release issues at a time.

Acceptance Criteria:

- [ ] The form accepts a theme for new retro items.
- [ ] The board supports filtering by theme.

## Functional Changes

- `CFR-001`: The API must accept, persist, and return `owner` and `theme` fields for retro items.
- `CFR-002`: The browser UI must provide inputs for `owner` and `theme` when creating a retro item.
- `CFR-003`: The browser UI must render owner and theme metadata and allow filtering by theme.

## Impact Analysis

- Impacted tasks: `TASK-001`, `TASK-002`, `TASK-004`, `TASK-005`
- Impacted components: `app/server.js`, `app/data/items.json`, `app/public/index.html`, `app/public/styles.css`, `app/public/app.js`, `app/README.md`
- Migration concerns: Existing persisted items must remain readable and should default missing `owner` and `theme` fields to empty owner and a baseline theme value.

## Non-Goals

- Free-form tagging or multi-select themes.

## Open Questions

- None. The change uses a single `theme` field with local filtering rather than introducing a larger taxonomy system.
