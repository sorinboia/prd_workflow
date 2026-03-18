# Codex CLI Playbook

This playbook defines the Codex-centered operating loop for this repository.

## Roles

- Main Codex session:
  - runs `workflow orchestrate ...`
  - reviews approval-gate artifacts
  - spawns worker sub-agents from packet files
  - writes worker result files
- Codex worker sub-agent:
  - reads one worker packet
  - performs task work
  - returns brokered JSON only
  - never mutates workflow state directly

## Main Loop

1. Run `workflow orchestrate next --project <dir>`.
2. If the next action is `approve_prd`:
   - inspect the prompt artifact
   - create or update the approved PRD file
   - run `workflow orchestrate approve-prd --project <dir> --prd <path>`
3. If the next action is `approve_manifest`:
   - inspect the prompt artifact
   - create the approved manifest proposal JSON
   - run `workflow orchestrate approve-manifest --project <dir> --proposal <path> --manifest-file <name>`
4. If the next action is `run_workers`:
   - run `workflow orchestrate run --project <dir>`
   - run `workflow orchestrate packets --project <dir>`
   - spawn one Codex sub-agent per pending packet
   - collect valid worker-result JSON from each sub-agent
   - write each result file to the packet's `result_file`
   - run `workflow orchestrate run --project <dir>` again
5. If the next action is `process_results`:
   - run `workflow orchestrate run --project <dir>`
6. If the next action is `approve_task`:
   - inspect the review task and related artifacts
   - run `workflow orchestrate approve-task --project <dir> --task <id>`
7. Repeat until the next action is `complete`.

## Worker Sub-Agent Prompting

Recommended main-agent delegation prompt:

- Task: execute the packet
- Path: packet file path
- Constraints:
  - use the packet as source of truth
  - stay within owned files and contracts
  - do not run `workflow task ...`
  - return JSON only
- Expected output:
  - valid worker-result JSON

The main Codex session should validate the returned JSON against `schemas/worker-result.schema.json` before writing it to disk when practical.

## Useful Commands

- `workflow orchestrate status --project <dir>`
- `workflow orchestrate next --project <dir>`
- `workflow orchestrate approvals --project <dir>`
- `workflow orchestrate packets --project <dir>`
- `workflow orchestrate packet --project <dir> --task <id>`
- `workflow orchestrate results --project <dir>`
