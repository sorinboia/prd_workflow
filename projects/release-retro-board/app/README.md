# Release Retro Board

Release Retro Board is a local sample app used to exercise this repository's PRD workflow end to end. The baseline app provides a persisted API, a browser UI for release retro items, counters, and status filtering. The accepted change PRD extends the app with owner and theme metadata plus theme filtering.

## Run

From the repository root:

```bash
node ./projects/release-retro-board/app/server.js
```

Open `http://localhost:4310`.

## Baseline Behavior

- `GET /api/items` returns the persisted retro items from `app/data/items.json`.
- `POST /api/items` accepts `title`, `category`, `status`, `owner`, and `theme`.
- The UI loads the current retro items, updates counters, and filters by status.
- The UI renders owner and theme metadata and supports filtering by theme.

## Change PRD Behavior

- Existing stored items remain readable after the owner/theme extension and default missing values during normalization.
- New retro items can include an owner and one theme from `process`, `tooling`, or `communication`.
- Theme filtering can be combined with the existing status filter.

## Manual Verification Checklist

- [ ] Start the server and confirm the page loads in the browser.
- [ ] Confirm the seeded retro items appear on first load.
- [ ] Create a new item with a title, category, and status.
- [ ] Confirm the new item appears immediately without a full page reload.
- [ ] Switch the status filter and confirm the visible list changes.
- [ ] Reload the page and confirm the created item persists.
- [ ] Restart the server and confirm persisted items are still available.
- [ ] Create a new item with an owner and a theme.
- [ ] Confirm owner and theme are rendered in the item card.
- [ ] Apply the theme filter and confirm only matching items remain visible.
