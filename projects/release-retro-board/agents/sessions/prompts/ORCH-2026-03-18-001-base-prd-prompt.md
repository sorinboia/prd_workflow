You are drafting a base PRD for a resumable multi-agent workflow.

Rules:
- Preserve only the scope described in the provided project brief.
- Use stable requirement IDs such as `FR-001`.
- Keep the output aligned to the repository template and return Markdown only.
- Do not include execution state, agent state, or task decomposition.

Project name:
Release Retro Board

Project brief:
Build a small release retro board application to test this PRD workflow framework end to end.

Baseline scope:
- Node server with a small persisted JSON API.
- Browser UI for creating and viewing release retro items.
- Counters and filters for status.
- Local README with run and verification steps.

Later change scope should extend the app with owner and theme metadata plus filtering.


Constraints:
None provided.

Target template:

# PRD: <Project Or Initiative Name>

## Metadata

- PRD ID: `PRD-BASE-001`
- Status: `draft`
- Owner: `<owner>`
- Created: `<YYYY-MM-DD>`
- Last Updated: `<YYYY-MM-DD>`

## Overview

Describe the product or capability, the problem it solves, and why it matters.

## Goals

- `<goal 1>`
- `<goal 2>`
- `<goal 3>`

## Non-Goals

- `<non-goal 1>`
- `<non-goal 2>`

## Users

- Primary user: `<user>`
- Secondary user: `<user>`

## User Stories

### US-001: <Title>

Description: As a `<user>`, I want `<capability>` so that `<outcome>`.

Acceptance Criteria:

- [ ] `<criterion>`
- [ ] `<criterion>`

## Functional Requirements

- `FR-001`: `<requirement>`
- `FR-002`: `<requirement>`

## Constraints

- `<constraint>`

## Success Metrics

- `<metric>`

## Open Questions

- `<question>`

