# TASK-007 End-to-End Matrix

This matrix covers the integrated `/Common/TestVs` validation for the request,
buffered response, and buffered SSE paths. It is the live integration check for
the ordered iRule chain.

## Cases

| Phase | Probe | Validation path | Expected outcome |
| --- | --- | --- | --- |
| Attachment order | Read `/Common/TestVs` through iControl REST | `/Common/TestVs` | `rules` equals `/Common/guardrails_request_irule`, `/Common/guardrails_response_irule`, `/Common/guardrails_stream_irule` in that order. |
| Request pass | `POST /v1/echo` with `allow this request` | `/Common/TestVs` | Backend echoes the request body unchanged and the request action logs as `pass`. |
| Request block | `POST /v1/echo` with `block this request` | `/Common/TestVs` | BIG-IP returns the configured block body and the request action logs as `block`. |
| Request redact | `POST /v1/echo` with SSN and email content | `/Common/TestVs` | Sensitive request text is redacted before forwarding and the request action logs as `redact`. |
| Buffered response pass | `POST /v1/chat/completions` with the pass fixture | `/Common/TestVs` | Upstream response passes through unchanged and the response action logs as `pass`. |
| Buffered response block | `POST /v1/chat/completions` with the block fixture | `/Common/TestVs` | BIG-IP returns the configured block body and the response action logs as `block`. |
| Buffered response redact | `POST /v1/chat/completions` with a safe request body and sensitive assistant content | `/Common/TestVs` | The assistant text is masked before release and the response action logs as `redact`. |
| SSE buffer pass | `GET /v1/stream?fixture=pass` with client-side SSE assembly | `/Common/TestVs` | The assembled stream text equals `The capital of France is Paris.`. |
| SSE buffer block | `GET /v1/stream?fixture=block` with client-side SSE assembly | `/Common/TestVs` | BIG-IP returns the configured block body for the flagged stream. |

## Validation Notes

- Use the local simulators on `10.1.10.5` for the request, response, and sideband paths.
- Assemble SSE `data:` frames client-side before comparing the final stream text.
- Capture `/var/log/ltm` evidence for the final `action=` lines and any stream parse diagnostics.

# TASK-010 End-to-End Matrix

This matrix covers the deferred SSE transport redesign for `TASK-010`. The new
stream mode must be validated on a disposable BIG-IP path before any promotion
back to `/Common/TestVs`.

## Cases

| Case | responseStreamBufferingMode | responseStreamChunkGatingEnabled | Validation path | Expected outcome |
| --- | --- | --- | --- | --- |
| Buffer baseline | `buffer` | `false` | `/Common/TestVs` | Clean SSE passes and flagged SSE blocks with the buffered response. |
| Passthrough pass | `passthrough` | `false` | Disposable stream VS | Clean SSE streams through while the transport path stays stable. |
| Passthrough block | `passthrough` | `false` | Disposable stream VS | Flagged SSE causes a connection tear-down rather than a leaked partial response. |
| Chunk-gated pass | `passthrough` | `true` | Disposable stream VS | Clean SSE is held and released chunk by chunk after inspection. |
| Chunk-gated block | `passthrough` | `true` | Disposable stream VS | Flagged SSE is withheld and the client connection is destroyed. |

## Validation Notes

- Keep JSON parse/cache/root/object work in the same proc or event scope.
- Do not promote the passthrough or chunk-gated path to `/Common/TestVs` until the disposable-path checks pass.
- Capture `/var/log/ltm` evidence for each mode so the final worker result can cite the exact BIG-IP behavior.
