# Task Manifest: PRD-BASE-001

## Metadata

- Manifest ID: `TM-001`
- Source PRD: `PRD-BASE-001`
- Generated On: `2026-03-19`
- Status: `draft`

## Interface Contract

- BIG-IP target partition is `/Common`; preserve unrelated existing settings on `/Common/TestVs`.
- Traffic validation uses `/Common/TestVs` with destination `/Common/10.1.10.10:80` and existing backend path through `/Common/testPool`.
- Local test services run on `10.1.10.5` using distinct ports and must not modify shared pool objects outside this project scope.
- Shared iRule library files define reusable procs and contracts consumed by the request, buffered-response, and stream iRules.
- Provisioning task owns BIG-IP data groups, monitors, and any new pool or iRule object creation; behavior tasks consume those object names and must not rename them.
- Management UI owns iControl REST writes to BIG-IP data groups and must not introduce a management virtual server or management iRule.
- Every task that changes BIG-IP or iRule behavior must deploy to BIG-IP, run ordered traffic through `/Common/TestVs`, inspect `/var/log/ltm`, and return machine-readable validation evidence.

## Tasks

### TASK-001: Create deterministic backend and sideband simulators on 10.1.10.5

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§1.1`, `§3`, `§6`, `§8`
- Depends On: `none`
- Priority: `1`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/test-services/backend_server.py`
  - `projects/f5-ai-guardrails-irules/app/test-services/sideband_server.py`
  - `projects/f5-ai-guardrails-irules/app/test-services/README.md`
- Interface Ownership:
  - `Owns the deterministic backend and sideband simulator contracts, ports, request/response fixtures, and how local services bind to 10.1.10.5 for later BIG-IP validation.`
- Definition of Done:
  - `A local backend service on 10.1.10.5 provides repeatable JSON and SSE responses needed by the PRD flows.`
  - `A local sideband simulator on 10.1.10.5 returns pass, block, and redact verdicts with deterministic payloads.`
  - `Service startup and smoke-check instructions are documented for later validation tasks.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/test-services/backend_server.py`
  - `projects/f5-ai-guardrails-irules/app/test-services/sideband_server.py`
  - `projects/f5-ai-guardrails-irules/app/test-services/README.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `false`
  - Validation Instructions:
    - `Start both local services on 10.1.10.5 and confirm their endpoints respond before handing off.`
  - Target Identifiers:
    - `10.1.10.5`
    - `backend simulator`
    - `sideband simulator`

### TASK-002: Author shared guardrails iRule library files and proc contracts

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§2`, `§3`, `§6.11`, `§10.3`, `§10.4`, `§10.5`
- Depends On: `TASK-001`
- Priority: `2`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_common.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_json.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_redaction.tcl`
- Interface Ownership:
  - `Owns reusable iRule procs for config lookup, matcher/path evaluation, sideband request composition, response parsing, logging, and redaction helpers that other iRules call but do not redefine.`
- Definition of Done:
  - `Reusable TCL/iRule library source files exist and define stable proc interfaces for the downstream data-plane iRules.`
  - `The shared code covers data-group lookup, sideband request assembly, verdict parsing, and redaction helper behavior required by the PRD.`
  - `The library files are structured so multiple BIG-IP iRules can share them without duplicating logic.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_common.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_json.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_redaction.tcl`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Deploy library-backed iRule code to BIG-IP in /Common and verify the resulting iRule objects load without syntax errors.`
    - `Inspect /var/log/ltm after deployment to confirm no runtime or parse errors are emitted.`
  - Target Identifiers:
    - `/Common`
    - `/Common/TestVs`

### TASK-003: Provision guardrails data groups and supporting BIG-IP objects

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§2.1`, `§6.12`, `§7`, `§7.3.1`, `§7.5`, `§10.5`
- Depends On: `TASK-001`
- Priority: `3`
- Suggested Owner Type: `platform`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/bigip/provision_guardrails.py`
  - `projects/f5-ai-guardrails-irules/app/bigip/guardrails_seed_data.json`
  - `projects/f5-ai-guardrails-irules/app/bigip/README.md`
- Interface Ownership:
  - `Owns creation and update of BIG-IP data groups, monitors, any new sideband test pool or profile references, and the stable object names consumed by the iRule and UI tasks.`
- Definition of Done:
  - `Required guardrails data groups are created or updated in /Common with seed data that supports the PRD flows.`
  - `Supporting BIG-IP objects needed for sideband and test traffic are provisioned without disturbing unrelated TestVs settings.`
  - `Provisioning is repeatable through a scripted interface.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/bigip/provision_guardrails.py`
  - `projects/f5-ai-guardrails-irules/app/bigip/guardrails_seed_data.json`
  - `projects/f5-ai-guardrails-irules/app/bigip/README.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Use iControl REST against BIGIP_HOST to create or verify the required /Common data groups and supporting objects.`
    - `Verify object existence after creation and record exact BIG-IP identifiers in validation evidence.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `/Common/testPool`
    - `guardrails_host_configs`
    - `guardrails_api_keys`
    - `guardrails_patterns`
    - `guardrails_globals`

### TASK-004: Implement request inspection iRule and request-phase policy handling

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§3`, `§4`, `§6`, `§10.2`, `§10.3`, `§10.4`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`
- Priority: `4`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_request_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/request_cases.json`
- Interface Ownership:
  - `Owns request-phase inspection, extraction, matcher evaluation, sideband invocation, request redaction, and request blocking behavior without taking ownership of response or stream processing.`
- Definition of Done:
  - `Request inspection iRule source exists as a separate BIG-IP iRule file.`
  - `The request path supports pass, block, and redact flows using the shared library contracts and configured data groups.`
  - `Live traffic through /Common/TestVs proves request behavior and logs are correct.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_request_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/request_cases.json`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Deploy the request iRule to BIG-IP and attach it in the approved order for request-phase testing.`
    - `Run client traffic through /Common/TestVs covering pass, block, and redact request scenarios.`
    - `Inspect /var/log/ltm after traffic and include the relevant evidence.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `/Common/testPool`
    - `request inspection`

### TASK-005: Implement buffered response inspection and response redaction iRule

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§5`, `§6`, `§10.2`, `§10.3`, `§10.4`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`
- Priority: `5`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_response_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/response_cases.json`
- Interface Ownership:
  - `Owns buffered response inspection, blocking, and response-body redaction behavior for non-stream responses; it consumes the shared library and does not own SSE/stream handling.`
- Definition of Done:
  - `Buffered response inspection logic exists as a separate BIG-IP iRule file.`
  - `The response path supports pass, block, and redact outcomes defined by the PRD for non-stream payloads.`
  - `Live traffic through /Common/TestVs proves buffered response behavior and logs are correct.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_response_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/response_cases.json`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Deploy the response iRule to BIG-IP and attach it in the approved order for buffered-response testing.`
    - `Run client and server traffic through /Common/TestVs covering pass, block, and redact response scenarios.`
    - `Inspect /var/log/ltm after traffic and include the relevant evidence.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `/Common/testPool`
    - `buffered response inspection`

### TASK-006: Implement streaming SSE inspection and chunk-gating iRule

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§5`, `§6`, `§10.2`, `§10.3`, `§10.4`
- Depends On: `TASK-001`, `TASK-002`, `TASK-003`
- Priority: `6`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_stream_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/stream_cases.json`
- Interface Ownership:
  - `Owns SSE and long-lived stream parsing, buffering, passthrough, chunk overlap, final inspection, and chunk-gating behavior; it does not own non-stream request or buffered response logic.`
  - `Must keep JSON::parse cache/root/object handles in the same proc or event scope; do not return JSON-derived element handles across proc boundaries on this TMOS build.`
- Definition of Done:
  - `Streaming inspection logic exists as a separate BIG-IP iRule file.`
  - `The implementation covers the PRD stream modes, including buffer mode, passthrough mode, chunking, overlap, and optional final/full-body inspection.`
  - `Live SSE traffic through /Common/TestVs proves stream behavior and logs are correct.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/irules/guardrails_stream_irule.tcl`
  - `projects/f5-ai-guardrails-irules/app/irules/fixtures/stream_cases.json`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Deploy the stream iRule to BIG-IP and attach it in the approved order for SSE testing.`
    - `Do not reintroduce the HTTP::collect/HTTP_RESPONSE_DATA SSE path or proc-returned JSON element handles on TMOS 21.0.0 without a fresh staged live bisect.`
    - `Run SSE client traffic through /Common/TestVs covering buffer, passthrough, and chunk-gated scenarios.`
    - `Inspect /var/log/ltm after traffic and include the relevant evidence.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `/Common/testPool`
    - `stream inspection`

### TASK-007: Integrate multi-iRule ordering on TestVs and validate end-to-end BIG-IP behavior

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§1.3`, `§3`, `§5`, `§6`, `§10.1`, `§10.2`
- Depends On: `TASK-003`, `TASK-004`, `TASK-005`, `TASK-006`
- Priority: `7`
- Suggested Owner Type: `platform`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/bigip/attach_irules.py`
  - `projects/f5-ai-guardrails-irules/app/validation/end_to_end_matrix.md`
- Interface Ownership:
  - `Owns the final ordered attachment of the multiple BIG-IP iRules to /Common/TestVs and the integrated end-to-end validation matrix across request, response, and stream flows.`
- Definition of Done:
  - `The separate iRules are attached to /Common/TestVs in a stable order without removing unrelated virtual settings.`
  - `End-to-end traffic through TestVs exercises the integrated request, response, and stream paths against the local simulators on 10.1.10.5.`
  - `Validation evidence proves the integrated BIG-IP behavior and captures any remaining gaps.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/bigip/attach_irules.py`
  - `projects/f5-ai-guardrails-irules/app/validation/end_to_end_matrix.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Attach the separate iRules to /Common/TestVs in the approved order and confirm the attachment set through iControl REST.`
    - `Run ordered end-to-end traffic across request, buffered response, and SSE scenarios.`
    - `Inspect /var/log/ltm and include explicit evidence for the integrated run.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `/Common/testPool`
    - `10.1.10.5:8080`

### TASK-008: Build the standalone management UI for BIG-IP data groups

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§1.1`, `§2.1`, `§7`, `§7.3.1`, `§7.4`, `§7.5`
- Depends On: `TASK-003`
- Priority: `8`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/styles.css`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Interface Ownership:
  - `Owns the standalone operator UI and client-side validation for reading and writing BIG-IP data groups through iControl REST; it consumes the stable object names from the provisioning task and must not create a management virtual or iRule.`
- Definition of Done:
  - `The UI can read and write the required BIG-IP data groups through the BIG-IP management API.`
  - `Client-side validation enforces the PRD constraints before writes are issued.`
  - `The UI workflow is documented for operators.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/styles.css`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Use the UI or its documented calls against BIGIP_HOST to create or update data-group entries.`
    - `Verify the resulting data-group updates via iControl REST and then by exercising traffic through /Common/TestVs.`
  - Target Identifiers:
    - `BIGIP_HOST`
    - `guardrails_host_configs`
    - `guardrails_api_keys`
    - `guardrails_patterns`
    - `guardrails_globals`

### TASK-009: Review parity against the PRD and capture remaining gaps

- Source PRD: `PRD-BASE-001`
- Requirement Refs: `§1`, `§2`, `§3`, `§5`, `§6`, `§7`, `§10`
- Depends On: `TASK-007`, `TASK-008`
- Priority: `9`
- Suggested Owner Type: `reviewer`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/validation/parity-review.md`
- Interface Ownership:
  - `Consumes the integrated BIG-IP behavior and UI outputs to produce the final parity review and acceptance record without redefining implementation contracts.`
- Definition of Done:
  - `The implementation is checked against the PRD and any remaining deltas are documented explicitly.`
  - `The review includes confirmation that the solution uses multiple source files and multiple BIG-IP iRules.`
  - `The task ends in review with a clear acceptance summary.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/validation/parity-review.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Re-run representative end-to-end traffic through /Common/TestVs after the full system is integrated.`
    - `Verify the UI-driven data-group changes are reflected in runtime traffic behavior.`
    - `Collect final /var/log/ltm evidence and summarize any remaining deviations from the PRD.`
  - Target Identifiers:
    - `/Common/TestVs`
    - `BIGIP_HOST`
    - `10.1.10.5`
