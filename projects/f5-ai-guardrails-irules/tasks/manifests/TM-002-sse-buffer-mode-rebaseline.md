# TM-002: SSE Buffer-Mode Rebaseline

- Manifest ID: `TM-002`
- Source Change PRD: `CPRD-001`
- Created At: `2026-03-24T07:22:00Z`

## Task Adjustments

### TASK-006: Implement safe buffered SSE inspection iRule

- Source PRD: `CPRD-001`
- Requirement Refs: `§Summary`, `§Accepted Scope Change`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`
- Priority: `6`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_stream_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/test-services/backend_server.py`
- Interface Ownership:
  - `Owns buffered SSE inspection only.`
  - `Must not claim passthrough or chunk-gated enforcement support.`
  - `Must keep JSON::parse cache/root/object handles in the same proc or event scope.`
- Definition of Done:
  - `SSE responses on /Common/TestVs are buffered with HTTP::collect and inspected safely.`
  - `Chunk-size, overlap, collectFull, and final inspection options are honored in buffered mode.`
  - `Live validation shows a clean SSE fixture passes through and a blocking SSE fixture returns the configured blocking response.`

### TASK-010: Implement passthrough and chunk-gated SSE inspection redesign

- Source PRD: `CPRD-001`
- Requirement Refs: `§Accepted Scope Change`, `§Follow-On Work`
- Depends On: `TASK-006`
- Priority: `10`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_stream_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/validation/end_to_end_matrix.md`
- Interface Ownership:
  - `Owns deferred passthrough and chunk-gated SSE behavior and any transport-specific redesign needed to implement it safely.`
- Definition of Done:
  - `Passthrough and chunk-gated SSE inspection are implemented without reintroducing the known TMOS crash patterns.`
  - `Live validation proves pass/block behavior for the deferred stream modes on BIG-IP.`
