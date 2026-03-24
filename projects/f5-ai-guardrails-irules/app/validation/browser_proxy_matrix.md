# TASK-016 Browser Proxy Matrix

## Scope

This matrix records the accepted browser validation for `CPRD-003`. It focuses
on the one-process Python host that now serves both the operator UI and the
same-origin management proxy routes without any separate static-file harness.

## Environment

- Date: `2026-03-24`
- Browser: `Chromium` via Playwright
- Combined host origin used for validation: `http://127.0.0.1:3000`
- UI route: `http://127.0.0.1:3000/`
- Same-origin proxy route: `http://127.0.0.1:3000/api/management/v1`
- BIG-IP management host: `10.1.1.4`
- Supported startup path: `python3 app/proxy/management_proxy.py --config app/proxy/config.example.json`

## Cases

| Case | Action | Expected outcome | Result |
| --- | --- | --- | --- |
| Combined host root route | Start the checked-in Python proxy and request `/` on `127.0.0.1:3000` | The same Python process serves the UI entry page directly from the proxy origin | Passed |
| Combined host health route | Request `/api/management/v1/healthz` on `127.0.0.1:3000` | The same Python process returns the proxy health payload and advertises `/api/management/v1` on the same origin | Passed |
| Chromium same-origin load | Open `http://127.0.0.1:3000/` in Chromium and click `Load data groups` with `host=10.1.1.4`, `username=admin`, `password=admin`, `verifySsl=false` | Chromium loads the UI from the proxy origin and uses only same-origin `/api/management/v1/...` routes for `config`, `ensure`, and `load` | Passed |
| Chromium same-origin safe save | Click `Save group` for `guardrails_globals` without modifying the loaded records | Chromium sends a same-origin `PUT /api/management/v1/data-groups/guardrails_globals` request and the UI reports save success | Passed |
| Separate harness removal | Validate the supported manual flow using only the combined Python proxy process on port `3000` | The checked-in flow no longer requires a second static-file server or temporary harness on another port | Passed |

## Notes

- The previous validation baseline for `CPRD-002` used a temporary local
  harness on `127.0.0.1:4100`. That harness was not started for this run.
- Chromium request capture for the supported flow showed only:
  - `GET /`
  - `GET /styles.css`
  - `GET /app.js`
  - `GET /api/management/v1/config`
  - `POST /api/management/v1/data-groups/ensure`
  - `POST /api/management/v1/data-groups/load`
  - `PUT /api/management/v1/data-groups/guardrails_globals`
- No browser request targeted `https://10.1.1.4/mgmt/...` directly.
