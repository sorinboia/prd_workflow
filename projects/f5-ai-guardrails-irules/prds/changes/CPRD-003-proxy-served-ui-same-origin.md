# CPRD-003: Proxy-Served Same-Origin UI Hosting

- Change PRD ID: `CPRD-003`
- Project ID: `PROJECT-910`
- Base PRD: `PRD-BASE-001`
- Related Change PRDs: `CPRD-002`
- Status: `accepted`
- Created At: `2026-03-24T09:30:55Z`

## Summary

`CPRD-002` introduced a Python management proxy so the browser no longer calls
BIG-IP management endpoints directly. That solved the upstream certificate and
browser fetch failure, but the validated browser flow still depended on a
separate temporary static-file harness to serve the UI from the same origin as
the proxy.

This change closes that packaging gap. The existing Python proxy must also
serve the operator UI files from the same process and same origin, so operators
can start one basic Python service and use the UI without a second local
server, custom harness, or separate CORS setup.

## Problem Statement

The current solution is functionally correct but operationally incomplete:

- the management API proxy is checked in as a Python service
- the operator UI still lives as static files under `app/ui`
- manual browser testing currently requires an extra ad hoc same-origin static
  server in front of the proxy

That leaves an avoidable usability gap. The intended operator flow is one basic
Python service that serves both:

- the UI under `/`
- the management API under `/api/management/v1/*`

With that model, the proxy owns same-origin behavior directly and the browser no
longer needs any separate CORS accommodation.

## Goals

- Serve the existing operator UI from the same Python proxy process that
  already handles management API requests.
- Make the default local and lab operator workflow a one-process startup path.
- Keep the solution intentionally simple and Python-only, without introducing a
  separate web framework or reverse-proxy dependency.
- Ensure the browser talks only to the same origin served by the proxy.
- Make the proxy the single place that owns origin behavior and any CORS
  response handling needed for the supported workflow.
- Preserve the existing UI behavior and proxy API contract added by `CPRD-002`.

## Non-Goals

- No rewrite of the UI into another framework.
- No new generic static-site server or bundler pipeline.
- No new multi-service deployment topology for local use.
- No generic BIG-IP management passthrough beyond the existing focused proxy
  routes.
- No support commitment for arbitrary cross-origin browser clients.

## Scope

This change covers:

- serving `app/ui/index.html`, `app/ui/app.js`, `app/ui/styles.css`, and any
  related static UI assets from the Python proxy process
- keeping `/api/management/v1/*` on the same origin as the UI
- documenting the new one-process startup path
- browser validation that confirms the combined server works end to end without
  a separate static harness

This change does not cover:

- new management features
- changes to the BIG-IP data-group model
- changes to the existing proxy route payloads unless required for the combined
  host behavior

## User Stories

### US-001: Start one Python service for the operator workflow

**Description:** As an operator, I want one Python process to serve both the UI
and the management API so that I can run and test the console without a second
local server.

**Acceptance Criteria:**

- [ ] Starting the proxy process also serves the UI entry page
- [ ] The UI assets load from the same process and same origin as the API
- [ ] The documented local run flow no longer depends on a temporary harness

### US-002: Keep browser traffic same-origin by default

**Description:** As an operator, I want the browser to use one origin for the
UI and the management API so that browser CORS behavior is no longer part of
the normal workflow.

**Acceptance Criteria:**

- [ ] The browser loads the UI from the proxy origin
- [ ] The browser sends management requests only to same-origin
      `/api/management/v1/*` routes
- [ ] The supported browser flow does not require a separate CORS helper
- [ ] Verify in browser using the project browser-validation flow

### US-003: Preserve the existing proxy and UI contracts

**Description:** As a maintainer, I want the combined host change to preserve
the current UI and proxy responsibilities so that the packaging fix does not
silently redesign the management flow.

**Acceptance Criteria:**

- [ ] The existing proxy API contract from `CPRD-002` remains intact
- [ ] The UI continues to use relative same-origin routes
- [ ] The proxy remains the only component that owns origin and CORS behavior

### US-004: Validate the combined host in a real browser

**Description:** As a maintainer, I want proof that the checked-in Python proxy
can now serve the full UI and API flow directly so that the temporary harness is
no longer required.

**Acceptance Criteria:**

- [ ] Chromium loads the UI directly from the Python proxy origin
- [ ] `Load data groups` succeeds through the combined host
- [ ] A safe save succeeds through the combined host
- [ ] Validation records that no separate static harness was required
- [ ] Verify in browser using the project browser-validation flow

## Functional Requirements

- `FR-1`: The Python management proxy must serve the operator UI files from the
  same process that handles `/api/management/v1/*`.
- `FR-2`: The default root route `/` must load the UI entry page.
- `FR-3`: Static UI assets required by the current operator console must be
  served with correct content types from the same Python server.
- `FR-4`: The combined server must preserve the existing management API routes
  and behavior from `CPRD-002`.
- `FR-5`: The browser UI must continue to use only relative same-origin API
  calls and must not reintroduce direct BIG-IP or alternate-origin fetches.
- `FR-6`: The supported browser workflow must not require a second static-file
  server or ad hoc local harness.
- `FR-7`: The proxy must remain the single owner of origin behavior for the
  supported browser flow, including any CORS headers it chooses to emit.
- `FR-8`: Documentation must describe the new one-process startup and manual
  test flow.
- `FR-9`: Validation must prove that one Python process serves both the UI and
  the API successfully in Chromium.

## Design Considerations

- Keep the implementation basic. Python standard-library serving behavior is
  preferred over adding a framework.
- The combined server should not blur file ownership: proxy code owns URL space
  and headers; UI code owns browser behavior and operator messaging.
- If unknown UI routes need handling, prefer a conservative static-serving
  approach suitable for the current single-page console rather than a more
  complex router.

## Technical Considerations

- `CPRD-002` already established a working same-origin proxy contract and a
  proxy-backed UI.
- The current missing piece is packaging the UI and proxy together under one
  Python entry point.
- The implementation should stay small and explicit rather than becoming a
  general-purpose web platform.
- Validation should confirm the browser now loads directly from the Python proxy
  origin rather than from a helper harness on another port.

## Success Metrics

- An operator can start one Python process and open the guardrails console
  without a second local server.
- Chromium loads the UI and successfully completes data-group load/save actions
  from that one origin.
- The checked-in manual test flow no longer depends on inline ad hoc Python
  harness code.

## Impacted Areas

- `CPRD-002` operator workflow and documentation
- `app/proxy/management_proxy.py`
- `app/proxy/README.md`
- `app/proxy/config.example.json`
- `app/ui/index.html`
- `app/ui/app.js`
- `app/ui/README.md`
- browser validation artifacts under `app/validation/`

## Open Questions

- Should the combined host expose the UI only at `/`, or also support direct
  static asset paths under a dedicated prefix such as `/ui/` if future assets
  grow?
- Should the proxy emit permissive CORS headers at all for non-browser tooling,
  or should the supported path stay strictly same-origin until a real consumer
  requires more?
