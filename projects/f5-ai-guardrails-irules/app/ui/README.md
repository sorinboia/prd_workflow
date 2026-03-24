# Guardrails Console

This directory contains the operator UI that is served by the Python management proxy for the guardrails BIG-IP data groups.

## Purpose

The UI reads and writes the four stable `/Common` string data groups used by the PRD:

- `guardrails_globals`
- `guardrails_host_configs`
- `guardrails_api_keys`
- `guardrails_patterns`

It does not create a management virtual server or a management iRule. Those remain out of scope for this task.

## Operator Flow

1. Start the Python proxy from `app/proxy`; it serves both `/` and `/api/management/v1/*` from one origin.
2. Enter the BIG-IP host and credentials.
3. Use `Load data groups` to ensure the four stable objects exist and then load them through `/api/management/v1/data-groups/load`.
4. Edit the JSON records in place.
5. Save each group after validation passes. The UI prevents duplicate save clicks while a proxy request is still in flight.
6. Use export/import for backup or seed synchronization.

The supported local and lab flow is one Python process. A separate static-file server or temporary browser harness is not part of the supported path.

## API Shape

The browser does not call BIG-IP management endpoints directly. When loaded from the proxy origin, it uses relative same-origin proxy routes under:

`/api/management/v1`

The proxy then performs the server-side BIG-IP iControl REST calls for:

`/mgmt/tm/ltm/data-group/internal`

Expected record format:

- `name`: the record key
- `data`: a JSON string stored in the internal string data group

## Validation Notes

Client-side validation enforces the PRD rules before writes are sent:

- host config enum and range checks
- API key blocking response defaults and bounds
- pattern context, API key reference, regex, and matcher checks

The UI also protects the `__default__` host record from deletion.

## Diagnostics

The UI renders structured proxy diagnostics for:

- authentication failures
- upstream TLS verification failures
- network reachability failures
- malformed BIG-IP responses
- malformed proxy request payloads
- save/write failures

Operators should be able to distinguish those cases without opening browser devtools.

## Browser Note

The `Verify upstream SSL` control applies to the proxy-to-BIG-IP connection,
not to browser networking. In the lab, `false` allows the proxy to reach the
self-signed BIG-IP management certificate while the browser stays on trusted
same-origin requests.

## Run

```bash
python3 app/proxy/management_proxy.py
```

Then open the proxy origin directly:

```text
http://127.0.0.1:3000/
```

That single Python process serves this UI and the proxy API together.
