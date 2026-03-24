# Guardrails Management Proxy

This directory contains the same-origin proxy/backend for browser-safe BIG-IP
management access and proxy-served UI hosting.

## Purpose

The service serves the checked-in operator UI and terminates browser requests on
the same origin before talking to BIG-IP iControl REST server-side. That keeps
browser TLS trust handling out of the operator workflow, prevents direct browser
calls to BIG-IP management endpoints, and removes the need for a separate local
static-file harness.

## Route Contract

Base path:

`/api/management/v1`

UI hosting:

- `GET /` serves `app/ui/index.html`
- `GET /app.js`, `GET /styles.css`, and related checked-in UI assets are served
  from `app/ui`
- non-API routes without a file extension fall back to the UI entry page

Health and configuration:

- `GET /api/management/v1/healthz`
- `GET /api/management/v1/config`

Data-group operations:

- `GET /api/management/v1/data-groups`
- `POST /api/management/v1/data-groups/load`
- `POST /api/management/v1/data-groups/save`
- `POST /api/management/v1/data-groups/ensure`
- `GET /api/management/v1/data-groups/<group>`
- `POST /api/management/v1/data-groups/<group>/load`
- `POST /api/management/v1/data-groups/<group>/ensure`
- `PUT /api/management/v1/data-groups/<group>`
- `PATCH /api/management/v1/data-groups/<group>`

Supported stable groups:

- `guardrails_globals`
- `guardrails_host_configs`
- `guardrails_api_keys`
- `guardrails_patterns`

## Request Shape

The proxy accepts connection details either in a top-level `connection` object
or as top-level fields for convenience.

```json
{
  "connection": {
    "host": "10.1.1.4",
    "port": 443,
    "authMode": "basic",
    "username": "admin",
    "password": "admin",
    "token": "",
    "verifySsl": false,
    "timeoutSeconds": 30
  }
}
```

For writes, the request must include a `records` array or a `dataGroups`
mapping, depending on the route.

## Error Envelope

Failure responses return structured JSON with an error `kind` that can be
rendered directly in the UI.

Known kinds:

- `certificate`
- `auth`
- `network`
- `malformed-response`
- `write`
- `not_found`
- `malformed-request`

## Configuration

Use `config.example.json` as the starting point for local runs. The service also
honors these environment variables:

- `BIGIP_HOST` or `BIGIP_IP`
- `BIGIP_PORT`
- `BIGIP_USERNAME`
- `BIGIP_PASSWORD`
- `BIGIP_TOKEN`
- `BIGIP_AUTH_MODE`
- `BIGIP_VERIFY_SSL`
- `BIGIP_TIMEOUT`
- `PROXY_HOST`
- `PROXY_PORT`
- `PROXY_UI_DIR`
- `PROXY_UI_INDEX`

`BIGIP_VERIFY_SSL=false` enables the lab-mode insecure upstream TLS behavior
server-side only. The browser never disables its own TLS verification.

`PROXY_UI_DIR` defaults to the checked-in `app/ui` directory. `PROXY_UI_INDEX`
defaults to `index.html`.

## Run

```bash
python3 app/proxy/management_proxy.py
```

Override the config file if needed:

```bash
python3 app/proxy/management_proxy.py --config app/proxy/config.example.json
```

Then open the same proxy origin in a browser:

```text
http://127.0.0.1:3000/
```

The UI and `/api/management/v1/*` routes are served by the same Python process.

## Smoke Checks

With the proxy running, confirm the combined host before testing writes:

```bash
curl -i http://127.0.0.1:3000/

curl http://127.0.0.1:3000/api/management/v1/healthz
```

With BIG-IP credentials available, the following should also return structured
JSON:

```bash
curl http://127.0.0.1:3000/api/management/v1/healthz

curl -X POST http://127.0.0.1:3000/api/management/v1/data-groups/load \
  -H 'Content-Type: application/json' \
  -d '{"connection":{"host":"10.1.1.4","authMode":"basic","username":"admin","password":"admin","verifySsl":false}}'

curl -X PUT http://127.0.0.1:3000/api/management/v1/data-groups/guardrails_globals \
  -H 'Content-Type: application/json' \
  -d '{"connection":{"host":"10.1.1.4","authMode":"basic","username":"admin","password":"admin","verifySsl":false},"records":[]}'
```

## Notes

- The proxy is intentionally small and purpose-built for the four stable data
  groups.
- The supported operator path is a single Python process. A separate local
  static server is no longer required.
- Errors should remain machine-readable so the browser UI can present auth, TLS,
  network, malformed-response, and write diagnostics without devtools.
