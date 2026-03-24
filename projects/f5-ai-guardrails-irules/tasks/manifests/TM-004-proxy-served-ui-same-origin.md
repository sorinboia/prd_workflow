# Task Manifest: CPRD-003

## Metadata

- Manifest ID: `TM-004`
- Source PRD: `CPRD-003`
- Generated On: `2026-03-24`
- Status: `accepted`

## Interface Contract

- TASK-014 owns the combined Python host contract. It serves the operator UI on
  `/` and related static asset paths, preserves `/api/management/v1/*`, and is
  the only task allowed to define origin and CORS behavior for the supported
  browser flow.
- TASK-015 owns only browser-side compatibility with the combined host. It must
  consume the proxy-served same-origin contract and must not alter proxy route
  shapes, add alternate-origin fetches, or reintroduce direct BIG-IP calls.
- TASK-016 owns validation evidence only. It may exercise the combined server
  end to end, but it must not change backend or UI contracts.

## Tasks

### TASK-014: Extend the Python proxy to serve the operator UI and API from one same-origin host

- Source PRD: `CPRD-003`
- Requirement Refs: `§Summary`, `§Goals`, `§User Stories`, `§Functional Requirements`, `§Technical Considerations`
- Depends On: `TASK-011`, `TASK-012`
- Priority: `14`
- Suggested Owner Type: `backend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/proxy/management_proxy.py`
  - `projects/f5-ai-guardrails-irules/app/proxy/README.md`
  - `projects/f5-ai-guardrails-irules/app/proxy/config.example.json`
- Interface Ownership:
  - `Owns the combined Python host contract for /, static UI assets, and /api/management/v1/*. Owns response headers and same-origin/CORS policy for the supported browser flow. No other task may redefine URL-space ownership or add a separate local static harness as part of the solution.`
- Definition of Done:
  - `Starting the Python proxy serves both the UI entry page and the existing management API routes from one origin.`
  - `The implementation remains basic and Python-based without introducing a separate web framework or reverse-proxy dependency.`
  - `Documentation reflects the one-process startup flow and no longer relies on an external local harness for the supported path.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/proxy/management_proxy.py`
  - `projects/f5-ai-guardrails-irules/app/proxy/README.md`
  - `projects/f5-ai-guardrails-irules/app/proxy/config.example.json`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Run the Python proxy and confirm / returns the UI while /api/management/v1/healthz still returns the proxy health payload.`
    - `Confirm the browser can load the UI directly from the proxy origin without any separate static server or harness.`
    - `Capture the exact startup/run steps that an operator now uses.`
  - Target Identifiers:
    - `127.0.0.1`
    - `/`
    - `/api/management/v1`
    - `management_proxy.py`

### TASK-015: Align the browser UI and docs with the proxy-served same-origin host

- Source PRD: `CPRD-003`
- Requirement Refs: `§Goals`, `§User Stories`, `§Functional Requirements`, `§Design Considerations`
- Depends On: `TASK-014`
- Priority: `15`
- Suggested Owner Type: `frontend`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Interface Ownership:
  - `Consumes the combined host contract from TASK-014. Owns browser-side wording, relative fetch behavior, and any small compatibility adjustments needed for proxy-served hosting. Must not change proxy route shapes, add cross-origin logic, or redefine origin policy.`
- Definition of Done:
  - `The UI works when loaded directly from the Python proxy origin.`
  - `The UI continues to use relative same-origin API routes only.`
  - `Documentation and operator text no longer imply that a separate static harness is part of the supported solution.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/ui/index.html`
  - `projects/f5-ai-guardrails-irules/app/ui/app.js`
  - `projects/f5-ai-guardrails-irules/app/ui/README.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Load the UI directly from the Python proxy origin in Chromium and verify browser requests remain same-origin.`
    - `Confirm the UI does not rely on a separate static server or harness in its documented flow.`
    - `Exercise load and save once to confirm the browser-side contract still holds.`
  - Target Identifiers:
    - `Chromium`
    - `/api/management/v1`
    - `guardrails_globals`

### TASK-016: Record validation evidence for the one-process proxy-served UI flow

- Source PRD: `CPRD-003`
- Requirement Refs: `§User Stories`, `§Functional Requirements`, `§Success Metrics`
- Depends On: `TASK-014`, `TASK-015`
- Priority: `16`
- Suggested Owner Type: `qa`
- Owned Files:
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_matrix.md`
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_evidence.md`
- Interface Ownership:
  - `Owns evidence updates only. It records the combined host validation outcome and must not alter the proxy or UI contracts.`
- Definition of Done:
  - `Validation shows one Python process served both the UI and API successfully.`
  - `Chromium evidence shows the UI loaded from the proxy origin and used same-origin management routes only.`
  - `Validation explicitly records that no separate static harness was required for the supported flow.`
- Deliverables:
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_matrix.md`
  - `projects/f5-ai-guardrails-irules/app/validation/browser_proxy_evidence.md`
- Worker Requirements:
  - Required Skills: `f5-bigip-icontrol-rest`, `f5-bigip-irules`
  - Requires Live Validation: `true`
  - Validation Instructions:
    - `Run the combined Python host in Chromium and record the exact origin used for both the UI and API.`
    - `Capture one successful load and one safe save through the one-process host.`
    - `Record that the previous separate static harness is no longer required for the checked-in manual flow.`
  - Target Identifiers:
    - `Chromium`
    - `/`
    - `/api/management/v1`
    - `guardrails_globals`
