# Idea Sprint Board Sample App

## Overview

This repo contains the static Idea Sprint Board single-page experience described in `PRD-BASE-001`. The README here explains how to run the app locally and how to manually verify the flows that satisfy the PRD requirements and interface contract in `TM-001`.

## Prerequisites

- A modern browser (Chrome, Edge, or Firefox).
- A local web server to serve static files (see the run steps below).

No build or backend service is required; the app lives entirely in `index.html`, `styles.css`, and `app.js`.

## Running the sample app

1. Open a terminal in `projects/idea-sprint-board/app`.
2. Start a static file server (any port is fine). For example:

   ```bash
   python3 -m http.server 8000
   ```

3. Open `http://localhost:8000` in your browser.
4. Confirm the page renders the form (`#idea-form`), filters (`#filter-status`, `#filter-priority`), summary counters (`#total-count`, `#planned-count`, `#active-count`, `#done-count`), and the idea list container (`#idea-list`).

You can stop the server with `Ctrl+C` when you are done.

## Manual QA checklist

- **Idea creation**: Enter a title, summary, priority, and status in the form, submit it, and confirm the new card appears immediately with the submitted values. The form should reset after submission, and the `#total-count` number should increment.
- **Filters update instantly**: Apply every status option (e.g., Planned, Active, Done) and each priority state via the dropdowns. The card grid should immediately reflect the filter combination, and when no ideas match, the empty-state message should explain that the current filters returned no results.
- **Status counters match stored ideas**: With multiple ideas on the board, verify that `#planned-count`, `#active-count`, and `#done-count` match the stored idea set by status and that `#total-count` equals their sum. The counters summarize the full board, not only the currently filtered subset.
- **Persistence across reloads**: After adding at least one idea, reload the page without clearing storage and confirm the ideas reappear and counts match. Optional: inspect `localStorage` (`idea-sprint-board-ideas`) to see the stored array.

Each checklist item maps back to PRD requirements `FR-001`, `FR-003`, and `FR-005` along with the interface IDs in `TM-001`, so verifying these steps proves compliance before sign-off.
