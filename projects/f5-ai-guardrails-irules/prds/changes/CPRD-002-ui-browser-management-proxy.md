# CPRD-002: Browser-Safe Management UI Proxy

- Change PRD ID: `CPRD-002`
- Project ID: `PROJECT-910`
- Base PRD: `PRD-BASE-001`
- Status: `draft`
- Created At: `2026-03-24T07:50:00Z`

## Summary

The current standalone management UI under `app/ui` renders in a real browser
but does not complete live reads from BIG-IP when served from a separate origin.
On March 24, 2026, a browser-driven validation against BIG-IP `10.1.1.4`
reproduced a live failure on the first `Load data groups` action:

- the page loaded successfully from `http://127.0.0.1:4173`
- the browser request to `https://10.1.1.4/mgmt/tm/ltm/data-group/internal/...`
  failed with `net::ERR_CERT_AUTHORITY_INVALID`
- the UI surfaced only `Failed to fetch`
- the UI currently reads `Verify SSL` from the form but does not apply it to
  browser networking behavior
- the current browser-to-BIG-IP model is also exposed to likely CORS failure
  because the management API is cross-origin from the UI origin

This change PRD defines a browser-safe operator flow by introducing a small
same-origin proxy/backend for the existing UI. The proxy will terminate the UI's
same-origin requests, handle BIG-IP management authentication server-side, allow
lab-mode insecure upstream TLS for BIG-IP access, and return explicit diagnostic
errors to the UI.

## Problem Statement

The existing UI implementation assumes a browser can call BIG-IP iControl REST
directly from the page origin. That assumption is not reliable in the current
lab and is not aligned with how browsers enforce TLS trust and cross-origin
policy.

As a result:

- operators cannot complete the core `Load data groups` action in a real browser
- the `Verify SSL` control is misleading because browser fetch does not honor it
- errors are too generic for operators to distinguish certificate, CORS, auth,
  or network failures
- the current UX does not provide a reliable path for live browser-based edits
  against the BIG-IP data groups

## Goals

- Make the existing management UI work reliably in a real browser by routing its
  BIG-IP management traffic through a same-origin proxy/backend.
- Preserve the current operator model and existing data-group concepts rather
  than replacing the UI with a different administration system.
- Support Chromium/Chrome in the current lab environment as the explicit browser
  target for this change.
- Support lab-mode insecure upstream BIG-IP TLS behind the proxy so the browser
  no longer fails on the BIG-IP certificate.
- Improve the UI so connection, authentication, save, and error states are
  clearer to operators.
- Prove success by loading all four data groups in a browser, performing a safe
  no-op save, and verifying resulting runtime behavior through `/Common/TestVs`.

## Non-Goals

- No replacement of the existing UI with a new admin portal or external
  management product.
- No direct browser bypass for invalid BIG-IP certificates.
- No requirement in this change to support arbitrary mobile browsers.
- No redesign of the data-plane iRules or runtime traffic pipeline outside what
  is needed to verify that management writes still affect traffic correctly.
- No expansion into a full RBAC, multi-user, or audit-log administration
  product.

## Scope

This change covers:

- a small same-origin proxy/backend for the existing UI
- browser-safe read/write access to the four stable BIG-IP data groups
- connection diagnostics for certificate, auth, network, and upstream API
  failures
- UX improvements around connection state, save feedback, and error messaging
- lab-environment validation in Chromium

This change does not require:

- replacing the current UI layout or data model
- changing the canonical BIG-IP data-group names
- adding a management virtual server or management iRule

## User Stories

### US-001: Load management data groups through a same-origin proxy

**Description:** As an operator, I want the browser UI to load BIG-IP data
groups through a same-origin backend so that browser TLS and CORS restrictions
do not block the workflow.

**Acceptance Criteria:**

- [ ] The UI no longer sends management requests directly from the browser to
      `https://<bigip>/mgmt/...`
- [ ] The UI can load `guardrails_globals`, `guardrails_host_configs`,
      `guardrails_api_keys`, and `guardrails_patterns` through a same-origin
      backend route
- [ ] The proxy/backend can authenticate to BIG-IP using the existing lab
      credentials flow
- [ ] A Chromium browser in the lab can load all four data groups successfully
- [ ] Verify in browser using the project browser-validation flow

### US-002: Support lab-mode insecure upstream TLS behind the proxy

**Description:** As an operator in the current lab, I want the proxy/backend to
reach BIG-IP even when its certificate is not trusted by the browser so that the
UI remains usable without unsafe browser overrides.

**Acceptance Criteria:**

- [ ] The proxy/backend supports a configuration mode for insecure upstream BIG-IP TLS
- [ ] The browser no longer fails with `net::ERR_CERT_AUTHORITY_INVALID` during
      normal UI usage
- [ ] The UI explicitly communicates whether upstream certificate verification is
      enabled or disabled in the proxy/backend configuration
- [ ] The implementation keeps this behavior server-side and does not attempt to
      disable browser certificate verification

### US-003: Show actionable connection diagnostics in the UI

**Description:** As an operator, I want clear diagnostics for connection and
save failures so that I can tell whether the problem is authentication,
certificate handling, upstream availability, or request validation.

**Acceptance Criteria:**

- [ ] The UI distinguishes at least these failure classes: auth failure,
      upstream TLS failure, network/unreachable BIG-IP, invalid data-group
      response, and save failure
- [ ] Error messages include enough context for an operator to act without
      opening browser devtools
- [ ] Success messages identify which data group was loaded or saved
- [ ] The generic `Failed to fetch` state is replaced with structured operator
      feedback
- [ ] Verify in browser using the project browser-validation flow

### US-004: Improve save UX and operator feedback

**Description:** As an operator, I want clearer save and connection UX so that I
can make changes confidently and understand what the UI is doing.

**Acceptance Criteria:**

- [ ] The UI visibly shows connection state while loading data groups
- [ ] The UI visibly shows save progress and save completion for each group
- [ ] The UI prevents duplicate save clicks while a request is in flight
- [ ] The UI preserves the current validation behavior and communicates
      validation errors before sending writes
- [ ] Verify in browser using the project browser-validation flow

### US-005: Verify runtime effect after a safe browser save

**Description:** As an operator, I want proof that the browser-managed data
group flow still affects runtime behavior so that the management path is not
decoupled from the BIG-IP traffic path.

**Acceptance Criteria:**

- [ ] A browser session can perform at least one safe no-op or reversible save
      through the UI
- [ ] The saved result is verified back via BIG-IP management readback
- [ ] A representative traffic check through `/Common/TestVs` is run after the
      save
- [ ] Validation records the exact browser action, BIG-IP object updated, and
      traffic outcome
- [ ] Verify in browser using the project browser-validation flow

## Functional Requirements

- `FR-1`: The system must introduce a same-origin backend component for the
  management UI so browser code no longer talks directly to the BIG-IP
  management origin.
- `FR-2`: The backend must expose routes for reading and writing the four stable
  BIG-IP data groups:
  `guardrails_globals`, `guardrails_host_configs`, `guardrails_api_keys`, and
  `guardrails_patterns`.
- `FR-3`: The backend must authenticate to BIG-IP using server-side credentials
  or tokens supplied through the operator UI request flow.
- `FR-4`: The backend must support a lab-compatible upstream TLS mode that can
  disable certificate verification between the proxy and BIG-IP.
- `FR-5`: The browser UI must call only same-origin management endpoints for
  load, save, sync, export, and import-backed validation flows.
- `FR-6`: The browser UI must provide explicit status messaging for connect,
  load, save, validation, and failure states.
- `FR-7`: The browser UI must surface structured diagnostics for upstream TLS,
  authentication, unreachable host, malformed response, and write errors.
- `FR-8`: The browser UI must preserve the current client-side validation rules
  for host configs, API keys, patterns, and globals before writes are sent.
- `FR-9`: The implementation must not create a management virtual server or a
  management iRule.
- `FR-10`: The implementation must preserve the existing BIG-IP object names and
  data-group record model already used by the project.
- `FR-11`: The implementation must support Chromium/Chrome in the lab as the
  explicit tested browser target.
- `FR-12`: Validation must prove that a browser can load all four data groups,
  perform a safe save, and then confirm runtime traffic still behaves correctly
  through `/Common/TestVs`.

## Design Considerations

- Preserve the current single-page UI layout unless a small UX change is needed
  to communicate status and diagnostics clearly.
- The current `Verify SSL` control should be reinterpreted as proxy/backend
  upstream verification state rather than a browser networking toggle.
- Error feedback should be visible inline in the operator workflow rather than
  only in browser console output.
- The operator should not need browser command-line flags or manual certificate
  bypasses to use the UI in the lab.

## Technical Considerations

- The current browser failure was reproduced from `http://127.0.0.1:4173`
  against BIG-IP `10.1.1.4` on March 24, 2026.
- The current UI uses browser `fetch(..., { mode: "cors" })` directly against
  BIG-IP iControl REST, which is incompatible with the observed certificate
  trust behavior and likely also vulnerable to CORS rejection.
- The proxy/backend should be small and purpose-built for the four data-group
  operations rather than a generic BIG-IP management pass-through.
- Server-side handling of BIG-IP credentials must avoid leaking secrets back to
  the browser beyond what is already intentionally entered by the operator.
- Validation should include browser-driven proof, BIG-IP readback proof, and a
  post-save runtime traffic check.

## Success Metrics

- In Chromium in the lab, the UI loads all four data groups successfully without
  browser certificate errors.
- An operator can complete a load and safe save workflow without seeing a raw
  `Failed to fetch` message.
- A no-op or reversible save succeeds through the browser UI and is confirmed by
  BIG-IP readback.
- A representative traffic check through `/Common/TestVs` passes after the
  browser-driven save.

## Impacted Baseline Areas

- Base PRD §1.1: management UI remains part of the system scope.
- Base PRD §1.3: architecture now needs a same-origin management helper/backend
  for browser-safe UI access.
- Base PRD §2.1: data groups remain the source of truth; the UI access path
  changes, not the storage model.
- Base PRD §7: management workflow needs a browser-safe implementation path and
  clearer diagnostics.

## Open Questions

- Should the proxy/backend be packaged as a lightweight local dev server within
  `app/ui`, or as a separate service directory under `app/`?
- Should the proxy/backend store BIG-IP credentials only in process memory for a
  session, or should it support environment-based defaults for lab use?
- Should browser validation become a mandatory workflow task for future UI
  changes affecting the management plane?
