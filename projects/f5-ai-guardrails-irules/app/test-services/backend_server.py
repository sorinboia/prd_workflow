#!/usr/bin/env python3
"""Deterministic backend simulator for PRD task TASK-001.

The service binds to 10.1.10.5 by default and exposes repeatable JSON and SSE
fixtures for later BIG-IP validation tasks.
"""

from __future__ import annotations

import argparse
import json
import threading
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Iterable
from urllib.parse import parse_qs, urlparse


DEFAULT_HOST = "10.1.10.5"
DEFAULT_PORT = 8080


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


def _extract_message_text(body: Dict[str, Any]) -> str:
    messages = body.get("messages")
    if isinstance(messages, list) and messages:
        contents = []
        for message in messages:
            if isinstance(message, dict):
                content = message.get("content")
                if isinstance(content, str):
                    contents.append(content)
                elif content is not None:
                    contents.append(json.dumps(content, sort_keys=True))
        if contents:
            return " ".join(contents)
    prompt = body.get("prompt")
    if isinstance(prompt, str):
        return prompt
    if isinstance(body.get("input"), str):
        return body["input"]
    if "_raw" in body:
        return body["_raw"]
    return ""


def _chat_completion_response(body: Dict[str, Any]) -> Dict[str, Any]:
    content = _extract_message_text(body)
    if not content:
        content = "No content supplied."
    return {
        "id": "chatcmpl-backend-sim-001",
        "object": "chat.completion",
        "created": 1710800000,
        "model": "backend-simulator",
        "choices": [
            {
                "index": 0,
                "message": {
                    "role": "assistant",
                    "content": f"Echo: {content}",
                },
                "finish_reason": "stop",
            }
        ],
    }


def _simple_json_fixture() -> Dict[str, Any]:
    return {
        "service": "backend",
        "fixture": "deterministic-json",
        "message": {
            "role": "assistant",
            "content": "The capital of France is Paris.",
        },
        "meta": {
            "language": "en",
            "source": "local-fixture",
        },
    }


def _stream_chunks(fixture: str = "pass") -> Iterable[str]:
    if fixture == "block":
        yield 'data: {"choices":[{"delta":{"content":"This stream should "}}]}\n\n'
        yield 'data: {"choices":[{"delta":{"content":"block immediately."}}]}\n\n'
        yield "data: [DONE]\n\n"
        return

    if fixture == "redact":
        yield 'data: {"choices":[{"delta":{"content":"Please redact this "}}]}\n\n'
        yield 'data: {"choices":[{"delta":{"content":"secret ssn 123-45-6789."}}]}\n\n'
        yield "data: [DONE]\n\n"
        return

    yield 'data: {"choices":[{"delta":{"content":"The capital of "}}]}\n\n'
    yield 'data: {"choices":[{"delta":{"content":"France is Paris."}}]}\n\n'
    yield "data: [DONE]\n\n"


class BackendHandler(BaseHTTPRequestHandler):
    server_version = "backend-simulator/1.0"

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

    def _send_sse(self, status: HTTPStatus, chunks: Iterable[str]) -> None:
        payload = "".join(chunks).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("Connection", "keep-alive")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)

        if parsed.path in {"/", "/healthz", "/health"}:
            self._send_json(
                HTTPStatus.OK,
                {
                    "service": "backend",
                    "status": "ok",
                    "bind_host": self.server.server_address[0],
                    "bind_port": self.server.server_address[1],
                },
            )
            return

        if parsed.path == "/v1/json":
            payload = _simple_json_fixture()
            payload["query"] = {key: values[0] for key, values in query.items() if values}
            self._send_json(HTTPStatus.OK, payload)
            return

        if parsed.path == "/v1/stream":
            fixture = query.get("fixture", ["pass"])[0]
            self._send_sse(HTTPStatus.OK, _stream_chunks(fixture))
            return

        self._send_json(
            HTTPStatus.NOT_FOUND,
            {
                "service": "backend",
                "error": "not_found",
                "path": parsed.path,
            },
        )

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        body = _read_json_body(self)

        if parsed.path in {"/v1/chat/completions", "/v1/completions"}:
            self._send_json(HTTPStatus.OK, _chat_completion_response(body))
            return

        if parsed.path == "/v1/echo":
            self._send_json(
                HTTPStatus.OK,
                {
                    "service": "backend",
                    "echo": body,
                    "bind_host": self.server.server_address[0],
                    "bind_port": self.server.server_address[1],
                },
            )
            return

        self._send_json(
            HTTPStatus.NOT_FOUND,
            {
                "service": "backend",
                "error": "not_found",
                "path": parsed.path,
            },
        )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the backend simulator.")
    parser.add_argument("--host", default=DEFAULT_HOST, help="Bind host (default: 10.1.10.5).")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Bind port (default: 8080).")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    server = ThreadingHTTPServer((args.host, args.port), BackendHandler)
    print(f"backend simulator listening on http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
