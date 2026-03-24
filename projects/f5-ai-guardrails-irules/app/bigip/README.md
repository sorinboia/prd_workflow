# BIG-IP Provisioning

This directory contains the repeatable BIG-IP provisioning assets for `TASK-003`.

## Objects Managed

- Internal string data groups in `/Common`:
  - `guardrails_globals`
  - `guardrails_host_configs`
  - `guardrails_api_keys`
  - `guardrails_patterns`
- Dedicated sideband pool in `/Common`:
  - `guardrails_sideband_pool` with member `10.1.10.5:18081`

The existing `/Common/TestVs` and `/Common/testPool` are treated as shared infrastructure and are not modified by this script.

## Seed Data

`guardrails_seed_data.json` stores the desired data-group records and pool members. It points the test backend origin at `http://10.1.10.5:8080` and the local sideband simulator at `http://10.1.10.5:18081/backend/v1/scans`.

## Usage

```bash
python3 provision_guardrails.py
```

Optional overrides:

```bash
python3 provision_guardrails.py \
  --seed-file /path/to/guardrails_seed_data.json \
  --cli-path /home/ubuntu/.codex/skills/f5-bigip-icontrol-rest/scripts/bigip_ltm.py
```

The script relies on `BIGIP_HOST`, `BIGIP_USERNAME`, and `BIGIP_PASSWORD`.
