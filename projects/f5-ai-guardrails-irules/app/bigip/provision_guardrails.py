#!/usr/bin/env python3
"""Provision guardrails BIG-IP data groups and supporting objects."""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any


SKILL_ROOT = Path("/home/ubuntu/.codex/skills/f5-bigip-icontrol-rest")
DEFAULT_CLI = SKILL_ROOT / "scripts" / "bigip_ltm.py"
DEFAULT_SEED = Path(__file__).with_name("guardrails_seed_data.json")


def run_cli(cli_path: Path, args: list[str]) -> Any:
    completed = subprocess.run(
        ["python3", str(cli_path), *args],
        check=True,
        capture_output=True,
        text=True,
        env=os.environ.copy(),
    )
    stdout = completed.stdout.strip()
    return json.loads(stdout) if stdout else {}


def run_cli_with_payload(cli_path: Path, base_args: list[str], payload: dict[str, Any]) -> Any:
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".json", delete=False) as handle:
        json.dump(payload, handle)
        handle.write("\n")
        temp_path = handle.name
    try:
        return run_cli(cli_path, [*base_args, "--body-file", temp_path])
    finally:
        try:
            os.unlink(temp_path)
        except FileNotFoundError:
            pass


def normalize_record_data(value: str) -> str:
    return value.replace("\\", "\\\\").replace("\"", "\\\"")


def normalized_records(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized = []
    for record in records:
        item = dict(record)
        if isinstance(item.get("data"), str):
            item["data"] = normalize_record_data(item["data"])
        normalized.append(item)
    return normalized


def ensure_datagroup(cli_path: Path, partition: str, datagroup: dict[str, Any]) -> str:
    name = datagroup["name"]
    payload = {
        "name": name,
        "partition": partition,
        "type": datagroup["type"],
        "records": normalized_records(datagroup["records"]),
    }
    try:
        run_cli(
            cli_path,
            ["get", "--resource", "datagroup", "--name", name, "--partition", partition],
        )
        run_cli(
            cli_path,
            [
                "delete",
                "--resource",
                "datagroup",
                "--name",
                name,
                "--partition",
                partition,
            ],
        )
        run_cli_with_payload(
            cli_path,
            ["create", "--resource", "datagroup"],
            payload,
        )
        return f"recreated /{partition}/{name}"
    except subprocess.CalledProcessError:
        run_cli_with_payload(
            cli_path,
            ["create", "--resource", "datagroup"],
            payload,
        )
        return f"created /{partition}/{name}"


def ensure_pool(cli_path: Path, pool: dict[str, Any]) -> str:
    name = pool["name"]
    partition = pool["partition"]
    try:
        run_cli(
            cli_path,
            ["get", "--resource", "pool", "--name", name, "--partition", partition],
        )
        run_cli_with_payload(
            cli_path,
            [
                "modify",
                "--resource",
                "pool",
                "--name",
                name,
                "--partition",
                partition,
                "--method",
                "PUT",
            ],
            {
                "loadBalancingMode": pool["loadBalancingMode"],
                "members": pool["members"],
            },
        )
        return f"updated /{partition}/{name}"
    except subprocess.CalledProcessError:
        run_cli_with_payload(cli_path, ["create", "--resource", "pool"], pool)
        return f"created /{partition}/{name}"


def verify_objects(cli_path: Path, partition: str, seed: dict[str, Any]) -> dict[str, Any]:
    verified = {"data_groups": [], "pools": []}
    for datagroup in seed["data_groups"]:
        result = run_cli(
            cli_path,
            ["get", "--resource", "datagroup", "--name", datagroup["name"], "--partition", partition],
        )
        verified["data_groups"].append(
            {
                "fullPath": result["fullPath"],
                "type": result["type"],
                "record_count": len(result.get("records", [])),
            }
        )
    for pool in seed.get("pools", []):
        result = run_cli(
            cli_path,
            [
                "get",
                "--resource",
                "pool",
                "--name",
                pool["name"],
                "--partition",
                pool["partition"],
                "--query",
                "expandSubcollections=true",
            ],
        )
        verified["pools"].append(
            {
                "fullPath": result["fullPath"],
                "members": [item["fullPath"] for item in result.get("membersReference", {}).get("items", [])],
            }
        )
    return verified


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Provision guardrails BIG-IP objects.")
    parser.add_argument("--seed-file", default=str(DEFAULT_SEED), help="Seed JSON file path.")
    parser.add_argument("--cli-path", default=str(DEFAULT_CLI), help="Path to bigip_ltm.py.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    seed = json.loads(Path(args.seed_file).read_text(encoding="utf-8"))
    cli_path = Path(args.cli_path)
    partition = seed["partition"]

    changes = []
    for datagroup in seed["data_groups"]:
      changes.append(ensure_datagroup(cli_path, partition, datagroup))
    for pool in seed.get("pools", []):
      changes.append(ensure_pool(cli_path, pool))

    verified = verify_objects(cli_path, partition, seed)
    print(json.dumps({"changes": changes, "verified": verified}, indent=2))


if __name__ == "__main__":
    main()
