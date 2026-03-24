#!/usr/bin/env python3
"""Verify or sync the ordered iRule attachment set on /Common/TestVs."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any


SKILL_ROOT = Path("/home/ubuntu/.codex/skills/f5-bigip-icontrol-rest")
DEFAULT_CLI = SKILL_ROOT / "scripts" / "bigip_ltm.py"
DEFAULT_PARTITION = "Common"
DEFAULT_VIRTUAL = "TestVs"
DEFAULT_RULES = [
    "/Common/guardrails_request_irule",
    "/Common/guardrails_response_irule",
    "/Common/guardrails_stream_irule",
]


def run_cli(cli_path: Path, args: list[str]) -> Any:
    completed = subprocess.run(
        ["python3", str(cli_path), "--no-pretty", *args],
        check=True,
        capture_output=True,
        text=True,
    )
    stdout = completed.stdout.strip()
    return json.loads(stdout) if stdout else {}


def run_cli_with_payload(cli_path: Path, base_args: list[str], payload: dict[str, Any]) -> Any:
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".json", delete=False) as handle:
        json.dump(payload, handle)
        handle.write("\n")
        temp_path = Path(handle.name)
    try:
        return run_cli(cli_path, [*base_args, "--body-file", str(temp_path)])
    finally:
        try:
            temp_path.unlink()
        except FileNotFoundError:
            pass


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify or sync the ordered iRule attachment set on /Common/TestVs.",
    )
    parser.add_argument("--cli-path", default=str(DEFAULT_CLI), help="Path to bigip_ltm.py.")
    parser.add_argument("--partition", default=DEFAULT_PARTITION, help="BIG-IP partition.")
    parser.add_argument("--virtual", default=DEFAULT_VIRTUAL, help="Virtual server name.")
    parser.add_argument(
        "--rule",
        dest="rules",
        action="append",
        help="Ordered iRule attachment name. Repeat to override the default sequence.",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Patch the virtual server when the live rule order differs.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    cli_path = Path(args.cli_path)
    desired_rules = args.rules or DEFAULT_RULES

    live = run_cli(
        cli_path,
        [
            "get",
            "--resource",
            "virtual",
            "--name",
            args.virtual,
            "--partition",
            args.partition,
        ],
    )
    current_rules = live.get("rules", [])
    changed = current_rules != desired_rules

    patch_result: Any = None
    if changed and args.apply:
        patch_result = run_cli_with_payload(
            cli_path,
            [
                "modify",
                "--resource",
                "virtual",
                "--name",
                args.virtual,
                "--partition",
                args.partition,
                "--method",
                "PATCH",
            ],
            {"rules": desired_rules},
        )
        live = run_cli(
            cli_path,
            [
                "get",
                "--resource",
                "virtual",
                "--name",
                args.virtual,
                "--partition",
                args.partition,
            ],
        )
        current_rules = live.get("rules", [])
        changed = current_rules != desired_rules

    print(
        json.dumps(
            {
                "virtual": f"/{args.partition}/{args.virtual}",
                "desired_rules": desired_rules,
                "current_rules": current_rules,
                "already_in_order": not changed,
                "patched": bool(patch_result),
                "live_last_modified": live.get("lastModifiedTime"),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
