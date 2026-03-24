# Task Manifest: CPRD-002

## Metadata

- Manifest ID: `TM-003`
- Source PRD: `CPRD-002`
- Generated On: `2026-03-24`
- Status: `draft`

## Interface Contract

- TASK-011 owns the same-origin management proxy/backend contract, including server-side BIG-IP authentication, upstream TLS mode selection, and structured diagnostics. No other task may reintroduce direct browser fetches to the BIG-IP management origin.
- TASK-012 owns the browser UI transport bridge and operator feedback updates on top of the existing data-group editor. It consumes the proxy contract from TASK-011 and must not bypass same-origin routes or redefine the canonical BIG-IP object names.
- TASK-013 owns browser validation evidence only. It may exercise the proxy and UI flow end to end, but it must not change the backend or UI contracts.

## Tasks

### TASK-011: Implement the same-origin management proxy/backend for browser-safe BIG-IP access

- Source PRD: `CPRD-002`
- Requirement Refs: `§Summary`, `§Goals`, `§Scope`, `§Functional Requirements`, `§Technical Considerations`
- Depends On: `TASK-008`
- Priority: `11`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/proxy/management_proxy.py`
  - `projects/f5-ai-guardrails-irules/app/proxy/README.md`
  - `projects/f5-ai-guardrails-irules/app/proxy/config.example.json`
- Interface Ownership:
  - `Owns the same-origin proxy routes for guardrails_globals, guardrails_host_configs, guardrails_api_keys, and guardrails_patterns, plus the server-side BIG-IP auth and insecure-upstream TLS behavior. The browser must only call these same-origin routes; direct browser calls to BIG-IP management endpoints are outside this task's contract.`
- Definition of Done:
  - `The proxy/backend can load and write the four stable BIG-IP data groups through same-origin routes.`
  - `The proxy/backend supports a lab-mode insecure upstream TLS setting without shifting certificate trust handling into the browser.`
  - `Failure responses distinguish certificate, auth, network, malformed-response, and write errors clearly enough for the UI to render structured diagnostics.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/proxy/management_proxy.py`
  - `projects/f5-ai-guardrails-irules/app/proxy/README.md`
  - `projects/f5-ai-guardrails-irules/app/proxy/config.example.json`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Run the proxy/backend in the lab and confirm the browser-facing routes reach BIG-IP through same-origin requests only.`
    - `Verify the insecure-upstream TLS mode works server-side while the browser remains on trusted same-origin requests.`
    - `Capture the exact diagnostic responses for auth, TLS, network, and write failures.`
  - Target Identifiers:
    - `BIGIP_HOST`
    - `guardrails_globals`
    - `guardrails_host_configs`
    - `guardrails_api_keys`
    - `guardrails_patterns`

### TASK-012: Wire the existing management UI to the same-origin proxy and improve operator feedback

- Source PRD: `CPRD-002`
- Requirement Refs: `§Summary`, `§Goals`, `§User Stories`, `§Functional Requirements`, `§Design Considerations`
- Depends On: `TASK-011`
- Priority: `12`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/styles.css`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Interface Ownership:
  - `Owns the browser-side fetch targets, connection state, save state, validation messaging, and error presentation for the existing UI. It consumes the same-origin proxy contract from TASK-011 and must not restore direct browser calls to BIG-IP management endpoints or change the canonical data-group model.`
- Definition of Done:
  - `The UI loads and saves the four data groups through same-origin routes instead of direct browser calls to BIG-IP.`
  - `The UI shows connection, save, and diagnostic state clearly enough for operators to understand auth, TLS, network, and validation failures without devtools.`
  - `The Verify SSL control is reflected as proxy/backend upstream verification state rather than a browser networking toggle.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/styles.css`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Load the UI in Chromium against the same-origin proxy and confirm the management requests no longer target https://<bigip>/mgmt/... directly.`
    - `Exercise load, save, and validation paths and verify the UI renders structured diagnostics from the proxy/backend.`
    - `Confirm duplicate save clicks are blocked while a request is in flight.`
  - Target Identifiers:
    - `BIGIP_HOST`
    - `Chromium`
    - `guardrails_globals`
    - `guardrails_host_configs`
    - `guardrails_api_keys`
    - `guardrails_patterns`

### TASK-013: Validate the browser-safe management flow and runtime effect after a safe save

- Source PRD: `CPRD-002`
- Requirement Refs: `§Summary`, `§User Stories`, `§Functional Requirements`, `§Success Metrics`
- Depends On: `TASK-011`, `TASK-012`
- Priority: `13`
- Suggested Owner Type: `qa`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_matrix.md`
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_evidence.md`
- Interface Ownership:
  - `Owns the browser validation matrix and evidence artifacts only. It may record the results of the proxy and UI flow, but it must not modify the proxy contract, UI transport contract, or BIG-IP object model.`
- Definition of Done:
  - `Chromium can load all four data groups through the same-origin proxy without browser certificate errors.`
  - `A safe no-op or reversible browser save completes successfully and is confirmed by BIG-IP readback.`
  - `A post-save traffic check through /Common/TestVs confirms the management flow still affects runtime behavior.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_matrix.md`
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_evidence.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Run the browser validation flow in Chromium and capture the exact load and save actions against the proxy-backed UI.`
    - `Confirm BIG-IP readback reflects the saved result before recording success.`
    - `Run the representative /Common/TestVs traffic check after the browser save and record the outcome.`
  - Target Identifiers:
    - `Chromium`
    - `BIGIP_HOST`
    - `/Common/TestVs`
    - `guardrails_globals`
    - `guardrails_host_configs`
    - `guardrails_api_keys`
    - `guardrails_patterns`
