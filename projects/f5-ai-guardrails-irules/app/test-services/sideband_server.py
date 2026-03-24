#!/usr/bin/env python3
"""Deterministic sideband simulator for PRD task TASK-001."""

from __future__ import annotations

import argparse
import json
import re
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Iterable, List, Tuple
from urllib.parse import parse_qs, urlparse


DEFAULT_HOST = "10.1.10.5"
DEFAULT_PORT = 18081

SSN_RE = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")


def _json_bytes(payload: Dict[str, Any]) -> bytes:
    return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")


def _read_json_body(handler: BaseHTTPRequestHandler) -> Dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length <= 0:
        return {}
    raw = handler.rfile.read(length)
    if not raw:
        return {}
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError:
        return {"_raw": raw.decode("utf-8", errors="replace")}
    return parsed if isinstance(parsed, dict) else {"_body": parsed}


def _extract_input(body: Dict[str, Any]) -> str:
    value = body.get("input")
    if isinstance(value, str):
        return value
    if "_raw" in body:
        return body["_raw"]
    return ""


def _resolve_verdict(handler: BaseHTTPRequestHandler, body: Dict[str, Any]) -> str:
    parsed = urlparse(handler.path)
    query = parse_qs(parsed.query)
    header_verdict = handler.headers.get("X-Test-Verdict", "").strip().lower()
    query_verdict = (query.get("verdict", [""])[0] or "").strip().lower()
    body_verdict = str(body.get("verdict", "")).strip().lower()

    for candidate in (header_verdict, query_verdict, body_verdict):
        if candidate in {"pass", "block", "redact"}:
            return candidate

    input_text = _extract_input(body).lower()
    if any(token in input_text for token in ("block", "deny", "forbidden", "malicious")):
        return "block"
    if any(token in input_text for token in ("redact", "secret", "ssn", "email", "mask")):
        return "redact"
    return "pass"


def _scan_matches(input_text: str) -> List[Dict[str, Any]]:
    matches: List[Dict[str, Any]] = []
    for label, pattern in (("ssn", SSN_RE), ("email", EMAIL_RE)):
        for match in pattern.finditer(input_text):
            start = match.start() + 1
            end = match.end()
            matches.append(
                {
                    "scannerId": f"regex_{label}",
                    "outcome": "redacted",
                    "data": {
                        "type": "regex",
                        "matches": [[start, end]],
                    },
                }
            )
    if matches:
        return matches

    sentinel = "__REDACT__"
    idx = input_text.find(sentinel)
    if idx >= 0:
        start = idx + 1
        end = idx + len(sentinel)
        return [
            {
                "scannerId": "regex_sentinel",
                "outcome": "redacted",
                "data": {
                    "type": "regex",
                    "matches": [[start, end]],
                },
            }
        ]

    return [
        {
            "scannerId": "regex_generic",
            "outcome": "redacted",
            "data": {
                "type": "regex",
                "matches": [[1, max(1, min(8, len(input_text) or 1))]],
            },
        }
    ]


def _build_response(verdict: str, input_text: str) -> Dict[str, Any]:
    if verdict == "pass":
        return {
            "result": {
                "outcome": "cleared",
                "scannerResults": [],
                "fixture": "pass",
            }
        }

    if verdict == "block":
        return {
            "result": {
                "outcome": "flagged",
                "scannerResults": [
                    {
                        "scannerId": "harmful_content",
                        "outcome": "failed",
                        "data": {},
                    }
                ],
                "fixture": "block",
            }
        }

    return {
        "result": {
            "outcome": "redacted",
            "scannerResults": _scan_matches(input_text),
            "fixture": "redact",
        }
    }


class SidebandHandler(BaseHTTPRequestHandler):
    server_version = "sideband-simulator/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003
        thread = threading.current_thread().name
        print(f"[{thread}] {self.address_string()} - {fmt % args}")

    def _send_json(self, status: HTTPStatus, payload: Dict[str, Any]) -> None:
        data = _json_bytes(payload)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path in {"/", "/healthz", "/health"}:
            self._send_json(
                HTTPStatus.OK,
                {
                    "service": "sideband",
                    "status": "ok",
                    "bind_host": self.server.server_address[0],
                    "bind_port": self.server.server_address[1],
                },
            )
            return
        self._send_json(
            HTTPStatus.NOT_FOUND,
            {
                "service": "sideband",
                "error": "not_found",
                "path": parsed.path,
            },
        )

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        body = _read_json_body(self)

        if parsed.path == "/backend/v1/scans":
            verdict = _resolve_verdict(self, body)
            input_text = _extract_input(body)
            self._send_json(HTTPStatus.OK, _build_response(verdict, input_text))
            return

        self._send_json(
            HTTPStatus.NOT_FOUND,
            {
                "service": "sideband",
                "error": "not_found",
                "path": parsed.path,
            },
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the sideband simulator.")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Bind host (default: 10.1.10.5).")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Bind port (default: 18081).")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    server = ThreadingHTTPServer((args.host, args.port), SidebandHandler)
    print(f"sideband simulator listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
