# Test Services

This directory contains the deterministic local simulators used by `TASK-001`.

## Services

`backend_server.py`

- Default bind: `10.1.10.5:8080`
- Provides repeatable JSON and SSE fixtures
- Exposes:
  - `GET /healthz`
  - `GET /v1/json`
  - `GET /v1/stream`
  - `POST /v1/chat/completions`
  - `POST /v1/completions`
  - `POST /v1/echo`

`sideband_server.py`

- Default bind: `10.1.10.5:18081`
- Implements the local guardrails scan stub
- Exposes:
  - `GET /healthz`
  - `POST /backend/v1/scans`

## Start

Run each service from this directory or with an absolute path:

```bash
python3 backend_server.py --host 10.1.10.5 --port 8080
python3 sideband_server.py --host 10.1.10.5 --port 18081
```

The ports are intentionally distinct so both services can run at the same time on `10.1.10.5`.

## Smoke Checks

Use these requests after startup:

```bash
curl http://10.1.10.5:8080/healthz
curl http://10.1.10.5:8080/v1/json
curl http://10.1.10.5:8080/v1/stream

curl -X POST http://10.1.10.5:18081/backend/v1/scans \
  -H 'Content-Type: application/json' \
  -d '{"input":"allow this request","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}'

curl -X POST http://10.1.10.5:18081/backend/v1/scans \
  -H 'Content-Type: application/json' \
  -d '{"input":"block this request","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}'

curl -X POST http://10.1.10.5:18081/backend/v1/scans \
  -H 'Content-Type: application/json' \
  -d '{"input":"redact 123-45-6789 and john@example.com","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}'
```

The sideband simulator returns the PRD-aligned outcomes:

- `pass` requests return `result.outcome = "cleared"`
- `block` requests return `result.outcome = "flagged"`
- `redact` requests return `result.outcome = "redacted"`

## Notes

- The backend SSE fixture emits a deterministic `The capital of France is Paris.` stream.
- The sideband simulator accepts either the request body text or an explicit `X-Test-Verdict` header/query parameter for fixture selection.
