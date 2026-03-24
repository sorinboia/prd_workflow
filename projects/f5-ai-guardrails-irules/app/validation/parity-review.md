# TASK-009 Parity Review

## Scope

This review checks the integrated PRD baseline against the live `/Common/TestVs`
deployment and records remaining gaps explicitly.

## Live Validation Summary

- `/Common/TestVs` currently has the expected ordered iRule chain:
  `/Common/guardrails_request_irule`, `/Common/guardrails_response_irule`,
  `/Common/guardrails_stream_irule`.
- The runtime data-group state reflects the UI-managed host configuration for
  `tests.local`, including `backendOrigin=http://10.1.10.5:8080` and
  `responseStreamBufferingMode=buffer`.
- Request pass traffic through `http://10.1.10.10/v1/echo` with
  `allow this request` returned the backend echo body and logged
  `action=pass`.
- Request block traffic through the same path with `block this request`
  returned the configured block body.
- Request and response redaction traffic through
  `http://10.1.10.10/v1/chat/completions` returned `X-Guardrails-Response-Action: redact`
  and masked the sensitive text in the released body.
- Buffered SSE baseline traffic through `http://10.1.10.10/v1/stream?fixture=pass`
  returned the assembled stream text `The capital of France is Paris.`.
- Buffered SSE block traffic through `http://10.1.10.10/v1/stream?fixture=block`
  returned the configured block body.

## Remaining Deltas

- No material PRD gap remains in the current accepted scope.
- `tests.local` still runs with `responseStreamBufferingMode=buffer` in the
  live host-config record, but TASK-010 completed the deferred passthrough and
  chunk-gated SSE validation on the disposable BIG-IP path and the deployed
  `/Common/guardrails_stream_irule` now carries the validated transport-aware
  branch.
- Stream-path diagnostics may still appear in `/var/log/ltm` during SSE
  parsing, but the accepted workflow now has live evidence for buffered,
  passthrough, and chunk-gated pass/block behavior without reintroducing the
  known crash patterns.

## Acceptance

The PRD baseline is acceptable for request, buffered response, and buffered SSE
behavior on `/Common/TestVs`, and the deferred TASK-010 stream transport work
has now been validated on BIG-IP. The implementation uses multiple source
files and multiple BIG-IP iRules as required, with no remaining material gap in
the accepted project scope.
