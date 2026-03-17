# Roadmap Lab

## Overview

Roadmap Lab is a small Node-backed planning app. The server exposes `GET /api/items` and `POST /api/items`, stores items in `data/items.json`, and serves the static frontend from `public/`.

## Running the baseline app

1. Open a shell in `projects/roadmap-lab/app`.
2. Start the server:

```bash
node server.js
```

3. Open `http://localhost:3000`.
4. Confirm the page loads the form, counters, status filter, and empty-state list.

## Baseline manual QA checklist

- Create an item with title, summary, and status. Confirm it appears immediately in the list.
- Check that `#count-total`, `#count-planned`, `#count-active`, and `#count-done` reflect the stored items.
- Change `#filter-status` and confirm the visible list updates immediately.
- Reload the page and confirm the created items reappear from the API-backed JSON file.
- Confirm `GET /api/items` returns the saved items and `POST /api/items` adds a new one.

## Change PRD verification

- Confirm the form exposes the new `#item-priority` select and `#item-tags` input, and that priority/tags can be set together.
- Create an item that includes a priority level and at least one tag, then confirm the list entry renders those values.
- Use `#filter-priority` and `#filter-tag` to narrow the visible list and ensure the UI updates immediately.
- Reload the page and verify both the UI and `GET /api/items` still reflect the saved priority and tags.
- Submit a priority/tag combination via `POST /api/items` and make sure the API response contains those fields.

## Notes

- The baseline version supports create and filter-by-status only.
- Priority and tags are introduced later by the change PRD; the final behavior adds optional `priority` and `tags` attributes to each item plus the matching filters defined in the manifest.
