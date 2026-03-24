# CPRD-001: SSE Buffer-Mode Rebaseline

- Change PRD ID: `CPRD-001`
- Project ID: `PROJECT-910`
- Base PRD: `PRD-BASE-001`
- Status: `accepted`
- Accepted At: `2026-03-24T07:22:00Z`

## Summary

Live validation on BIG-IP `10.1.1.4` showed that the original full-scope SSE implementation plan in `TASK-006` is not currently safe on this TMOS build as originally designed. Two independent crash hazards were reproduced:

1. SSE `HTTP::collect` / `HTTP_RESPONSE_DATA` designs that entered the prior implementation path.
2. Returning JSON-derived object handles across proc boundaries and dereferencing them later.

Further live work showed that a revised, single-collect buffered SSE path is now stable after removing the dangling JSON-handle pattern and correcting the sideband target for `tests.local`.

## Accepted Scope Change

`TASK-006` is re-scoped from full PRD-parity SSE handling to:

- Safe buffered SSE inspection only.
- Full-response buffering via `HTTP::collect`.
- SSE text extraction from the buffered response.
- In-memory chunk slicing with overlap for scanning.
- Full-assembled and final inspection flags honored in buffer mode.
- Live pass/block validation through `/Common/TestVs`.

The following capabilities are explicitly deferred out of `TASK-006`:

- `responseStreamBufferingMode=passthrough`
- `responseStreamChunkGatingEnabled=true`
- Inline passthrough enforcement semantics for already-sent bytes

## Follow-On Work

A new task will carry the deferred stream modes and any transport redesign they require:

- `TASK-010`: Implement passthrough and chunk-gated SSE inspection redesign

## Rationale

- This change preserves a real, validated SSE inspection capability on the current appliance.
- It removes the blocker for downstream integration work that only needs stable buffered stream handling.
- It avoids claiming parity for unsupported passthrough/chunk-gated modes.
