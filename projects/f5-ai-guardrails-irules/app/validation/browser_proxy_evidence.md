# TASK-016 Browser Proxy Evidence

## Summary

On March 24, 2026, `CPRD-003` was validated against the checked-in one-process
Python host at `http://127.0.0.1:3000`. The same process served the UI from `/`
and the management API from `/api/management/v1`, Chromium loaded the console
without any separate static harness, the browser issued same-origin management
requests only, and a safe no-op save of `guardrails_globals` completed
successfully through the proxy-served host.

## Combined Host Evidence

- Startup path used for the supported flow:

```bash
python3 app/proxy/management_proxy.py --config app/proxy/config.example.json
```

- `GET /` returned `200 OK` with the checked-in UI entry page from the proxy
  process on `http://127.0.0.1:3000/`.
- `GET /api/management/v1/healthz` returned `200 OK` from the same process with
  this runtime summary:
  - `basePath: /api/management/v1`
  - `listen.host: 127.0.0.1`
  - `listen.port: 3000`
  - `upstream.host: 10.1.1.4`
  - `upstream.verifySsl: false`

This confirms the supported operator path now uses one Python host for both the
UI and API surface.

## Chromium Load Evidence

- Chromium loaded the UI from `http://127.0.0.1:3000/`.
- The page reported:
  - status heading: `Connected`
  - status text: `Loaded all four data groups through the same-origin management proxy.`
  - diagnostic title: `Load complete`
  - diagnostic message: `The browser loaded the guardrails data groups through same-origin proxy routes instead of direct BIG-IP management calls.`
  - `guardrails_globals` state: `2 records loaded.`
- During the load flow, Chromium issued only same-origin requests to the proxy
  origin:
  - `GET /`
  - `GET /styles.css`
  - `GET /app.js`
  - `GET /api/management/v1/config`
  - `POST /api/management/v1/data-groups/ensure`
  - `POST /api/management/v1/data-groups/load`
- All captured responses for those requests returned `200`.
- No captured Chromium request targeted BIG-IP management directly, including
  no request to `https://10.1.1.4/mgmt/...`.

## Chromium Save Evidence

- A safe no-op browser save was executed for `guardrails_globals` from the same
  page loaded at `http://127.0.0.1:3000/`.
- Chromium issued:
  - `PUT /api/management/v1/data-groups/guardrails_globals`
- The save request returned `200`.
- After the save, the page reported:
  - status heading: `Saved`
  - status text: `Saved guardrails_globals.`
  - diagnostic title: `Globals saved`
  - diagnostic message: `guardrails_globals was written through the same-origin proxy without a direct browser call to BIG-IP.`
  - `guardrails_globals` state: `Saved successfully.`
  - request activity: `No request in flight.`

## Harness Removal Evidence

- The supported validation run used only the checked-in Python proxy on
  `127.0.0.1:3000`.
- The earlier temporary same-origin harness on `127.0.0.1:4100` was not used.
- No extra static-file server was required to open the UI or to complete the
  load/save browser flow.

## Conclusion

The accepted `CPRD-003` packaging change is evidenced end to end:

- one Python process served both the UI and the management API successfully
- Chromium loaded the UI from the proxy origin and used same-origin management
  routes only
- a safe no-op save of `guardrails_globals` succeeded through that same origin
- the checked-in manual flow no longer depends on a separate local static
  harness
