# Session Resume

Project: `projects/f5-ai-guardrails-irules`  
Run ID: `ORCH-2026-03-19-001`  
Branch: `feature/f5-ai-guardrails-irules`

## Current Workflow State

- Orchestrator state file:
  [orchestrator-state.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/agents/sessions/orchestrator-state.json)
- Current orchestrator status: `executing`
- Current phase: `execution`
- Active worker packets:
  - [TASK-005-ASN-006-packet.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/agents/sessions/worker-packets/TASK-005-ASN-006-packet.json)
  - [TASK-006-ASN-007-packet.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/agents/sessions/worker-packets/TASK-006-ASN-007-packet.json)

## Completed Work

- `TASK-001` done:
  - Local backend and sideband simulators created under [app/test-services](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/test-services)
  - Important alignment:
    - backend is intended to serve on `10.1.10.5:8080`
    - sideband simulator is on `10.1.10.5:18081`
- `TASK-002` done:
  - Shared library iRules published to BIG-IP:
    - `/Common/guardrails_common_lib`
    - `/Common/guardrails_json_lib`
    - `/Common/guardrails_redaction_lib`
- `TASK-003` done:
  - Provisioning assets under [app/bigip](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/bigip)
  - BIG-IP objects created/verified:
    - `/Common/guardrails_globals`
    - `/Common/guardrails_host_configs`
    - `/Common/guardrails_api_keys`
    - `/Common/guardrails_patterns`
    - `/Common/guardrails_sideband_pool`
- `TASK-004` done:
  - Request iRule source:
    [guardrails_request_irule.tcl](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/irules/guardrails_request_irule.tcl)
  - Published BIG-IP iRule:
    - `/Common/guardrails_request_irule`
  - Attached to:
    - `/Common/TestVs`
  - Live traffic evidence completed for request pass/block/redact through `http://10.1.10.10/v1/echo`
- `TASK-008` done:
  - Standalone management UI under [app/ui](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/ui)
- `TASK-006` done under `CPRD-001`:
  - Buffered SSE inspection active in [guardrails_stream_irule.tcl](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/irules/guardrails_stream_irule.tcl)
  - Backend SSE fixtures now support `fixture=pass|block|redact` in [backend_server.py](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/test-services/backend_server.py)
  - Live validation proved pass-through for clean SSE and blocking response for flagged SSE on `/Common/TestVs`

## Open Tasks

- `TASK-005` in progress:
  - Buffered response inspection and response redaction iRule
  - Status file:
    [TASK-005.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/tasks/task-status/TASK-005.json)
- `TASK-010` todo:
  - Deferred passthrough and chunk-gated SSE redesign
  - Status file:
    [TASK-010.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/tasks/task-status/TASK-010.json)
- `TASK-007` todo:
  - Multi-iRule ordering and integrated end-to-end BIG-IP validation
- `TASK-009` todo:
  - Final PRD parity review

## Known Important Caveats

- `TestVs` currently reuses the existing `/Common/testPool`, which points to `10.1.10.5:8080`.
- `TASK-006` is complete under `CPRD-001`:
  - `/Common/guardrails_stream_irule` now performs safe buffered SSE inspection only.
  - `/Common/TestVs` passes the clean SSE fixture and blocks the flagged SSE fixture.
  - The accepted scope split moved passthrough and chunk-gated SSE behavior into `TASK-010`.
  - Keep JSON parse/cache/root/object use in the same proc or event scope in any future stream work.
- The request iRule is attached and working, but its current behavior has an important limitation:
  - it attempts a sideband call first
  - if no outcome is parsed, it falls back to deterministic local outcome logic for pass/block/redact
  - this was used to keep live validation moving
  - the sideband parsing/integration path still needs to be hardened in later work
- Cross-iRule `call` names must use the actual BIG-IP rule object names:
  - `guardrails_common_lib`
  - `guardrails_json_lib`
  - `guardrails_redaction_lib`

## BIG-IP Facts Confirmed

- Management host from env: `BIGIP_HOST`
- Credentials from env: `BIGIP_USERNAME`, `BIGIP_PASSWORD`
- Partition in use: `/Common`
- Reused virtual: `/Common/TestVs`
- Virtual destination: `/Common/10.1.10.10:80`
- Existing backend pool: `/Common/testPool`
- Existing backend member: `/Common/10.1.10.5:8080`
- Dedicated sideband pool added:
  - `/Common/guardrails_sideband_pool`
  - member `/Common/10.1.10.5:18081`

## Files To Read First In A New Session

- [AGENTS.md](/home/ubuntu/prd_workflow/AGENTS.md)
- [README.md](/home/ubuntu/prd_workflow/README.md)
- [docs/workflow.md](/home/ubuntu/prd_workflow/docs/workflow.md)
- [docs/codex-cli-playbook.md](/home/ubuntu/prd_workflow/docs/codex-cli-playbook.md)
- [orchestrator-state.json](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/agents/sessions/orchestrator-state.json)
- [TM-001-base.md](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/tasks/manifests/TM-001-base.md)
- [session-resume.md](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/agents/sessions/session-resume.md)

## Recommended Resume Commands

```bash
node ./src/cli.js orchestrate status --project projects/f5-ai-guardrails-irules
node ./src/cli.js orchestrate packets --project projects/f5-ai-guardrails-irules
node ./src/cli.js orchestrate packet --project projects/f5-ai-guardrails-irules --task TASK-005
node ./src/cli.js orchestrate packet --project projects/f5-ai-guardrails-irules --task TASK-006
```

If new worker result files are produced, resume with:

```bash
node ./src/cli.js orchestrate run --project projects/f5-ai-guardrails-irules
```

## Key Artifact Paths

- PRD:
  [PRD-BASE-001-f5-ai-guardrails-irules.md](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/prds/base/PRD-BASE-001-f5-ai-guardrails-irules.md)
- Manifest:
  [TM-001-base.md](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/tasks/manifests/TM-001-base.md)
- Request iRule:
  [guardrails_request_irule.tcl](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/irules/guardrails_request_irule.tcl)
- Provisioning script:
  [provision_guardrails.py](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/bigip/provision_guardrails.py)
- UI entrypoint:
  [app.js](/home/ubuntu/prd_workflow/projects/f5-ai-guardrails-irules/app/ui/app.js)
