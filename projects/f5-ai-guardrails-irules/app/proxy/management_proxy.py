#!/usr/bin/env python3
"""Same-origin management proxy/backend for guardrails BIG-IP access.

The service terminates browser-origin requests and talks to BIG-IP iControl REST
server-side so the UI never needs to reach the management origin directly.
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import socket
import ssl
import threading
from dataclasses import dataclass
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Iterable, Mapping
from urllib import error, parse, request


BASE_PATH = "/api/management/v1"
DATA_GROUPS = (
    "guardrails_globals",
    "guardrails_host_configs",
    "guardrails_api_keys",
    "guardrails_patterns",
)
DEFAULT_PARTITION = "Common"
DEFAULT_TYPE = "string"
DEFAULT_TIMEOUT_SECONDS = 30.0
DEFAULT_SERVER_HOST = "127.0.0.1"
DEFAULT_SERVER_PORT = 3000


def _json_bytes(payload: Mapping[str, Any]) -> bytes:
    return json.dumps(payload, indent=2, sort_keys=True).encode("utf-8")


def _load_json_file(path: Path | None) -> dict[str, Any]:
    if not path:
        return {}
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_float(name: str, default: float) -> float:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _get_nested(mapping: Mapping[str, Any], keys: Iterable[str], default: Any = None) -> Any:
    current: Any = mapping
    for key in keys:
        if not isinstance(current, Mapping) or key not in current:
            return default
        current = current[key]
    return current


@dataclass(frozen=True)
class RuntimeConfig:
    listen_host: str
    listen_port: int
    ui_directory: Path
    ui_index: str
    upstream_host: str | None
    upstream_port: int
    upstream_verify_ssl: bool
    upstream_timeout_seconds: float
    upstream_auth_mode: str | None
    upstream_username: str | None
    upstream_password: str | None
    upstream_token: str | None

    @classmethod
    def from_sources(cls, config: Mapping[str, Any]) -> "RuntimeConfig":
        server_cfg = config.get("server", {}) if isinstance(config.get("server"), Mapping) else {}
        ui_cfg = config.get("ui", {}) if isinstance(config.get("ui"), Mapping) else {}
        upstream_cfg = config.get("upstream", {}) if isinstance(config.get("upstream"), Mapping) else {}
        proxy_dir = Path(__file__).resolve().parent
        default_ui_directory = proxy_dir.parent / "ui"

        ui_directory_raw = (
            os.environ.get("PROXY_UI_DIR")
            or ui_cfg.get("directory")
            or config.get("ui_directory")
            or str(default_ui_directory)
        )
        ui_directory = Path(str(ui_directory_raw))
        if not ui_directory.is_absolute():
            ui_directory = (proxy_dir / ui_directory).resolve()
        else:
            ui_directory = ui_directory.resolve()
        ui_index = str(
            os.environ.get("PROXY_UI_INDEX")
            or ui_cfg.get("index")
            or config.get("ui_index")
            or "index.html"
        ).strip() or "index.html"

        listen_host = str(
            server_cfg.get("host")
            or os.environ.get("PROXY_HOST")
            or config.get("listen_host")
            or DEFAULT_SERVER_HOST
        )
        listen_port = _env_int("PROXY_PORT", int(server_cfg.get("port") or config.get("listen_port") or DEFAULT_SERVER_PORT))

        upstream_host = (
            os.environ.get("BIGIP_HOST")
            or os.environ.get("BIGIP_IP")
            or upstream_cfg.get("host")
            or config.get("upstream_host")
        )
        upstream_port = _env_int(
            "BIGIP_PORT",
            int(upstream_cfg.get("port") or config.get("upstream_port") or 443),
        )
        upstream_verify_ssl = _env_bool(
            "BIGIP_VERIFY_SSL",
            bool(upstream_cfg.get("verify_ssl") if upstream_cfg.get("verify_ssl") is not None else config.get("upstream_verify_ssl", False)),
        )
        upstream_timeout_seconds = _env_float(
            "BIGIP_TIMEOUT",
            float(upstream_cfg.get("timeout_seconds") or config.get("upstream_timeout_seconds") or DEFAULT_TIMEOUT_SECONDS),
        )
        upstream_auth_mode = (
            os.environ.get("BIGIP_AUTH_MODE")
            or upstream_cfg.get("auth_mode")
            or config.get("upstream_auth_mode")
        )
        upstream_username = (
            os.environ.get("BIGIP_USERNAME")
            or upstream_cfg.get("username")
            or config.get("upstream_username")
        )
        upstream_password = (
            os.environ.get("BIGIP_PASSWORD")
            or upstream_cfg.get("password")
            or config.get("upstream_password")
        )
        upstream_token = (
            os.environ.get("BIGIP_TOKEN")
            or upstream_cfg.get("token")
            or config.get("upstream_token")
        )

        return cls(
            listen_host=listen_host,
            listen_port=listen_port,
            ui_directory=ui_directory,
            ui_index=ui_index,
            upstream_host=str(upstream_host) if upstream_host else None,
            upstream_port=upstream_port,
            upstream_verify_ssl=upstream_verify_ssl,
            upstream_timeout_seconds=upstream_timeout_seconds,
            upstream_auth_mode=str(upstream_auth_mode) if upstream_auth_mode else None,
            upstream_username=str(upstream_username) if upstream_username else None,
            upstream_password=str(upstream_password) if upstream_password else None,
            upstream_token=str(upstream_token) if upstream_token else None,
        )


def _redact_connection(connection: Mapping[str, Any]) -> dict[str, Any]:
    payload = {
        "host": connection.get("host"),
        "port": connection.get("port"),
        "authMode": connection.get("authMode"),
        "verifySsl": connection.get("verifySsl"),
        "timeoutSeconds": connection.get("timeoutSeconds"),
    }
    return {key: value for key, value in payload.items() if value is not None}


def _connection_from_request(body: Mapping[str, Any], runtime: RuntimeConfig) -> dict[str, Any]:
    request_connection: dict[str, Any] = {}
    if isinstance(body.get("connection"), Mapping):
        request_connection.update(body["connection"])
    for key in ("host", "port", "authMode", "username", "password", "token", "verifySsl", "timeoutSeconds"):
        if key in body:
            request_connection[key] = body[key]

    connection = {
        "host": request_connection.get("host") or runtime.upstream_host,
        "port": int(request_connection.get("port") or runtime.upstream_port or 443),
        "authMode": str(request_connection.get("authMode") or runtime.upstream_auth_mode or "basic").strip().lower(),
        "username": request_connection.get("username") or runtime.upstream_username or "",
        "password": request_connection.get("password") or runtime.upstream_password or "",
        "token": request_connection.get("token") or runtime.upstream_token or "",
        "verifySsl": bool(
            request_connection.get("verifySsl")
            if "verifySsl" in request_connection
            else runtime.upstream_verify_ssl
        ),
        "timeoutSeconds": float(request_connection.get("timeoutSeconds") or runtime.upstream_timeout_seconds or DEFAULT_TIMEOUT_SECONDS),
    }
    return connection


def _host_to_base_url(host: str | None, port: int) -> str:
    if not host:
        raise ValueError("BIG-IP host is required.")
    parsed = parse.urlparse(host if "://" in host else f"https://{host}")
    scheme = parsed.scheme or "https"
    hostname = parsed.hostname or parsed.path
    if not hostname:
        raise ValueError("BIG-IP host is required.")
    effective_port = parsed.port or port
    netloc = hostname
    if effective_port and ((scheme == "https" and effective_port != 443) or (scheme == "http" and effective_port != 80)):
        netloc = f"{hostname}:{effective_port}"
    return f"{scheme}://{netloc}"


def _bigip_headers(connection: Mapping[str, Any]) -> dict[str, str]:
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    auth_mode = str(connection.get("authMode") or "basic").lower()
    username = str(connection.get("username") or "")
    password = str(connection.get("password") or "")
    token = str(connection.get("token") or "")
    if auth_mode == "token" and token:
        headers["X-F5-Auth-Token"] = token.removeprefix("Bearer ").strip()
    elif username:
        creds = f"{username}:{password}".encode("utf-8")
        headers["Authorization"] = "Basic " + base64.b64encode(creds).decode("ascii")
    return headers


def _ssl_context(verify_ssl: bool) -> ssl.SSLContext:
    if verify_ssl:
        return ssl.create_default_context()
    return ssl._create_unverified_context()  # noqa: SLF001


def _request_json(
    connection: Mapping[str, Any],
    method: str,
    path: str,
    body: Mapping[str, Any] | None = None,
) -> tuple[int, Any]:
    base_url = _host_to_base_url(str(connection.get("host") or ""), int(connection.get("port") or 443))
    url = f"{base_url}{path}"
    headers = _bigip_headers(connection)
    payload = None if body is None else _json_bytes(body)
    req = request.Request(url, data=payload, method=method.upper(), headers=headers)
    timeout = float(connection.get("timeoutSeconds") or DEFAULT_TIMEOUT_SECONDS)
    context = _ssl_context(bool(connection.get("verifySsl")))
    try:
        with request.urlopen(req, timeout=timeout, context=context) as response:
            raw = response.read()
            text = raw.decode("utf-8", errors="replace")
            try:
                parsed = json.loads(text) if text.strip() else {}
            except json.JSONDecodeError as exc:  # pragma: no cover - handled by caller
                raise ValueError(f"Upstream returned non-JSON payload: {exc.msg}") from exc
            return response.status, parsed
    except error.HTTPError as exc:
        raw = exc.read() if hasattr(exc, "read") else b""
        text = raw.decode("utf-8", errors="replace")
        try:
            parsed = json.loads(text) if text.strip() else {}
        except json.JSONDecodeError:
            parsed = text
        message = f"BIG-IP returned HTTP {exc.code}."
        if isinstance(parsed, Mapping):
            message = str(parsed.get("message") or parsed.get("error") or parsed.get("code") or message)
        elif isinstance(parsed, str) and parsed.strip():
            message = parsed.strip()
        raise UpstreamHTTPError(
            "http",
            message,
            url,
            upstream_status=exc.code,
            upstream_body=parsed,
        ) from exc
    except error.URLError as exc:
        raise _translate_url_error(exc, url) from exc
    except TimeoutError as exc:
        raise UpstreamNetworkError("network", f"Timed out after {timeout} seconds while calling BIG-IP.", url) from exc


def _translate_url_error(exc: error.URLError, url: str) -> Exception:
    reason = getattr(exc, "reason", exc)
    if isinstance(reason, ssl.SSLCertVerificationError):
        return UpstreamTLSFailure("certificate", str(reason), url)
    if isinstance(reason, ssl.SSLError):
        message = str(reason)
        if "CERTIFICATE_VERIFY_FAILED" in message or "certificate verify failed" in message.lower():
            return UpstreamTLSFailure("certificate", message, url)
        return UpstreamTLSFailure("certificate", message, url)
    if isinstance(reason, socket.timeout):
        return UpstreamNetworkError("network", "Timed out while calling BIG-IP.", url)
    if isinstance(reason, OSError):
        return UpstreamNetworkError("network", str(reason), url)
    return UpstreamNetworkError("network", str(reason), url)


class UpstreamError(Exception):
    def __init__(self, kind: str, message: str, url: str, *, upstream_status: int | None = None, upstream_body: Any = None) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.url = url
        self.upstream_status = upstream_status
        self.upstream_body = upstream_body


class UpstreamTLSFailure(UpstreamError):
    pass


class UpstreamNetworkError(UpstreamError):
    pass


class UpstreamWriteError(UpstreamError):
    pass


class UpstreamAuthError(UpstreamError):
    pass


class UpstreamMalformedResponseError(UpstreamError):
    pass


class UpstreamNotFoundError(UpstreamError):
    pass


class UpstreamHTTPError(UpstreamError):
    pass


def _classify_http_error(exc: UpstreamHTTPError, operation: str) -> UpstreamError:
    body = exc.upstream_body
    status = int(exc.upstream_status or 0)
    message = f"BIG-IP returned HTTP {status}."
    if isinstance(body, Mapping):
        message = str(body.get("message") or body.get("error") or body.get("code") or message)
    elif isinstance(body, str) and body.strip():
        message = body.strip()

    if status in {401, 403}:
        return UpstreamAuthError("auth", message, exc.url, upstream_status=status, upstream_body=body)
    if status == 404:
        return UpstreamNotFoundError("not_found", message, exc.url, upstream_status=status, upstream_body=body)
    if operation == "load" and status == 200 and not isinstance(body, Mapping):
        return UpstreamMalformedResponseError("malformed-response", "BIG-IP returned a non-object JSON payload.", exc.url, upstream_status=status, upstream_body=body)
    if operation == "load" and isinstance(body, Mapping) and "records" not in body:
        return UpstreamMalformedResponseError("malformed-response", "BIG-IP response does not include a records array.", exc.url, upstream_status=status, upstream_body=body)
    if operation in {"save", "ensure"}:
        return UpstreamWriteError("write", message, exc.url, upstream_status=status, upstream_body=body)
    return UpstreamWriteError("write", message, exc.url, upstream_status=status, upstream_body=body)


def _ensure_group_name(group_name: str) -> str:
    if group_name not in DATA_GROUPS:
        raise KeyError(group_name)
    return group_name


def _datagroup_path(group_name: str) -> str:
    _ensure_group_name(group_name)
    return f"/mgmt/tm/ltm/data-group/internal/~{DEFAULT_PARTITION}~{group_name}"


def _load_group(connection: Mapping[str, Any], group_name: str) -> dict[str, Any]:
    path = _datagroup_path(group_name)
    try:
        status, payload = _request_json(connection, "GET", path)
    except UpstreamHTTPError as exc:
        classified = _classify_http_error(exc, "load")
        return {
            "ok": False,
            "group": group_name,
            "error": _error_payload(classified, group_name, "load"),
        }
    except UpstreamError as exc:
        return {
            "ok": False,
            "group": group_name,
            "error": _error_payload(exc, group_name, "load"),
        }

    if not isinstance(payload, Mapping):
        error_obj = UpstreamMalformedResponseError("malformed-response", "BIG-IP returned a non-object JSON payload.", path, upstream_status=status, upstream_body=payload)
        return {"ok": False, "group": group_name, "error": _error_payload(error_obj, group_name, "load")}
    records = payload.get("records")
    if not isinstance(records, list):
        error_obj = UpstreamMalformedResponseError("malformed-response", "BIG-IP response does not include a records array.", path, upstream_status=status, upstream_body=payload)
        return {"ok": False, "group": group_name, "error": _error_payload(error_obj, group_name, "load")}

    return {
        "ok": True,
        "operation": "load",
        "group": group_name,
        "data": payload,
        "connection": _redact_connection(connection),
    }


def _normalize_records(records: Any) -> list[dict[str, Any]]:
    if not isinstance(records, list):
        raise ValueError("records must be an array.")
    normalized: list[dict[str, Any]] = []
    for index, record in enumerate(records):
        if not isinstance(record, Mapping):
            raise ValueError(f"records[{index}] must be an object.")
        name = str(record.get("name", "")).strip()
        if not name:
            raise ValueError(f"records[{index}].name is required.")
        data = record.get("data")
        if isinstance(data, str):
            data_text = data
        else:
            data_text = json.dumps(data, indent=2, sort_keys=True)
        normalized.append({"name": name, "data": data_text})
    return normalized


def _validate_write_payload(group_name: str, payload: Mapping[str, Any]) -> list[dict[str, Any]]:
    errors = []
    if "records" not in payload:
        errors.append({"field": "records", "message": "records is required."})
        return errors
    try:
        _normalize_records(payload["records"])
    except ValueError as exc:
        errors.append({"field": "records", "message": str(exc)})
    return errors


def _write_group(connection: Mapping[str, Any], group_name: str, records: Any) -> dict[str, Any]:
    normalized_records = _normalize_records(records)
    body = {
        "name": group_name,
        "partition": DEFAULT_PARTITION,
        "type": DEFAULT_TYPE,
        "records": normalized_records,
    }
    path = _datagroup_path(group_name)
    collection_path = "/mgmt/tm/ltm/data-group/internal"
    try:
        status, payload = _request_json(connection, "PATCH", path, body)
        operation = "save"
    except UpstreamHTTPError as exc:
        if exc.upstream_status == 404:
            try:
                status, payload = _request_json(connection, "POST", collection_path, body)
                operation = "save"
            except UpstreamHTTPError as create_exc:
                classified = _classify_http_error(create_exc, "save")
                return {
                    "ok": False,
                    "group": group_name,
                    "error": _error_payload(classified, group_name, "save"),
                }
            except UpstreamError as create_exc:
                return {
                    "ok": False,
                    "group": group_name,
                    "error": _error_payload(create_exc, group_name, "save"),
                }
        else:
            classified = _classify_http_error(exc, "save")
            return {
                "ok": False,
                "group": group_name,
                "error": _error_payload(classified, group_name, "save"),
            }
    except UpstreamError as exc:
        return {"ok": False, "group": group_name, "error": _error_payload(exc, group_name, "save")}

    if not isinstance(payload, Mapping):
        error_obj = UpstreamMalformedResponseError("malformed-response", "BIG-IP returned a non-object JSON payload after write.", path, upstream_status=status, upstream_body=payload)
        return {"ok": False, "group": group_name, "error": _error_payload(error_obj, group_name, "save")}

    return {
        "ok": True,
        "operation": operation,
        "group": group_name,
        "data": payload,
        "connection": _redact_connection(connection),
    }


def _ensure_group(connection: Mapping[str, Any], group_name: str) -> dict[str, Any]:
    path = _datagroup_path(group_name)
    try:
        status, payload = _request_json(connection, "GET", path)
    except UpstreamHTTPError as exc:
        if exc.upstream_status != 404:
            classified = _classify_http_error(exc, "ensure")
            return {"ok": False, "group": group_name, "error": _error_payload(classified, group_name, "ensure")}
        try:
            status, payload = _request_json(
                connection,
                "POST",
                "/mgmt/tm/ltm/data-group/internal",
                {
                    "name": group_name,
                    "partition": DEFAULT_PARTITION,
                    "type": DEFAULT_TYPE,
                    "records": [],
                },
            )
        except UpstreamHTTPError as create_exc:
            classified = _classify_http_error(create_exc, "ensure")
            return {"ok": False, "group": group_name, "error": _error_payload(classified, group_name, "ensure")}
        except UpstreamError as create_exc:
            return {"ok": False, "group": group_name, "error": _error_payload(create_exc, group_name, "ensure")}
    except UpstreamError as exc:
        return {"ok": False, "group": group_name, "error": _error_payload(exc, group_name, "ensure")}

    if not isinstance(payload, Mapping) or "records" not in payload:
        error_obj = UpstreamMalformedResponseError("malformed-response", "BIG-IP response does not include a records array.", path, upstream_status=status, upstream_body=payload)
        return {"ok": False, "group": group_name, "error": _error_payload(error_obj, group_name, "ensure")}

    return {
        "ok": True,
        "operation": "ensure",
        "group": group_name,
        "data": payload,
        "connection": _redact_connection(connection),
    }


def _error_payload(exc: UpstreamError, group_name: str | None, operation: str) -> dict[str, Any]:
    payload = {
        "kind": exc.kind,
        "message": exc.message,
        "operation": operation,
    }
    if group_name is not None:
        payload["group"] = group_name
    if exc.upstream_status is not None:
        payload["upstreamStatus"] = exc.upstream_status
    if exc.url:
        payload["upstreamUrl"] = exc.url
    if exc.upstream_body is not None and not isinstance(exc.upstream_body, (bytes, bytearray)):
        payload["upstreamBody"] = exc.upstream_body
    return payload


def _parse_json_body(handler: BaseHTTPRequestHandler) -> dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length <= 0:
        return {}
    raw = handler.rfile.read(length)
    if not raw:
        return {}
    try:
        payload = json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"Request body must be valid JSON: {exc.msg}") from exc
    if not isinstance(payload, Mapping):
        raise ValueError("Request body must be a JSON object.")
    return dict(payload)


def _response(handler: BaseHTTPRequestHandler, status: int, payload: Mapping[str, Any]) -> None:
    data = _json_bytes(payload)
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)


def _route_matches(path: str, suffix: str) -> bool:
    return path == f"{BASE_PATH}{suffix}" or path == suffix


def _split_route(path: str) -> list[str] | None:
    if path == BASE_PATH:
        return []
    if not path.startswith(f"{BASE_PATH}/"):
        return None
    remainder = path[len(BASE_PATH) + 1 :]
    return [segment for segment in remainder.split("/") if segment]


def _group_summary(groups: Mapping[str, dict[str, Any]]) -> dict[str, Any]:
    summary = {"ok": True, "groups": groups}
    for item in groups.values():
        if not item.get("ok", False):
            summary["ok"] = False
            break
    return summary


def _guess_content_type(path: Path) -> str:
    content_type, _ = mimetypes.guess_type(path.name)
    if content_type:
        if content_type.startswith("text/"):
            return f"{content_type}; charset=utf-8"
        if content_type in {"application/javascript", "application/json"}:
            return f"{content_type}; charset=utf-8"
        return content_type
    return "application/octet-stream"


def _resolve_ui_path(runtime: RuntimeConfig, request_path: str) -> tuple[Path | None, bool]:
    if request_path == "/favicon.ico":
        return None, False
    if request_path in {"", "/"}:
        candidate = runtime.ui_directory / runtime.ui_index
        return candidate, True

    relative = request_path.lstrip("/")
    candidate = (runtime.ui_directory / relative).resolve()
    try:
        candidate.relative_to(runtime.ui_directory)
    except ValueError:
        return None, False

    if candidate.is_dir():
        candidate = candidate / runtime.ui_index
        try:
            candidate.relative_to(runtime.ui_directory)
        except ValueError:
            return None, False

    if candidate.exists():
        return candidate, False

    if "." not in Path(relative).name:
        return runtime.ui_directory / runtime.ui_index, True
    return candidate, False


class ManagementProxyHandler(BaseHTTPRequestHandler):
    server_version = "guardrails-management-proxy/1.0"

    @property
    def runtime(self) -> RuntimeConfig:
        return self.server.runtime_config  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: Any) -> None:  # noqa: A003
        thread = threading.current_thread().name
        print(f"[{thread}] {self.address_string()} - {fmt % args}")

    def _health_payload(self) -> dict[str, Any]:
        return {
            "ok": True,
            "service": "guardrails-management-proxy",
            "basePath": BASE_PATH,
            "dataGroups": list(DATA_GROUPS),
            "upstream": {
                "host": self.runtime.upstream_host,
                "port": self.runtime.upstream_port,
                "verifySsl": self.runtime.upstream_verify_ssl,
                "timeoutSeconds": self.runtime.upstream_timeout_seconds,
                "authMode": self.runtime.upstream_auth_mode,
            },
            "listen": {
                "host": self.runtime.listen_host,
                "port": self.runtime.listen_port,
            },
        }

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET,POST,PUT,PATCH,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = parse.urlparse(self.path)
        route = _split_route(parsed.path)
        if _route_matches(parsed.path, "/healthz") or _route_matches(parsed.path, "/config"):
            _response(self, HTTPStatus.OK, self._health_payload())
            return
        if route == []:
            _response(self, HTTPStatus.OK, self._health_payload())
            return
        if route == ["data-groups"]:
            connection = _connection_from_request({}, self.runtime)
            results = {group: _load_group(connection, group) for group in DATA_GROUPS}
            _response(self, HTTPStatus.MULTI_STATUS if not _group_summary(results)["ok"] else HTTPStatus.OK, _group_summary(results))
            return
        if route and route[0] == "data-groups" and len(route) == 2:
            try:
                group_name = _ensure_group_name(route[1])
            except KeyError:
                _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Unknown data group."}})
                return
            connection = _connection_from_request({}, self.runtime)
            result = _load_group(connection, group_name)
            status = HTTPStatus.OK if result.get("ok") else HTTPStatus.BAD_GATEWAY
            _response(self, status, result)
            return
        if not parsed.path.startswith(BASE_PATH):
            self._serve_ui(parsed.path)
            return
        _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Route not found."}})

    def do_POST(self) -> None:  # noqa: N802
        parsed = parse.urlparse(self.path)
        route = _split_route(parsed.path)
        try:
            body = _parse_json_body(self)
        except ValueError as exc:
            _response(
                self,
                HTTPStatus.BAD_REQUEST,
                {"ok": False, "error": {"kind": "malformed-request", "message": str(exc)}},
            )
            return

        connection = _connection_from_request(body, self.runtime)

        if route == ["data-groups", "load"]:
            groups = body.get("groups") or list(DATA_GROUPS)
            if not isinstance(groups, list):
                _response(self, HTTPStatus.BAD_REQUEST, {"ok": False, "error": {"kind": "malformed-request", "message": "groups must be an array."}})
                return
            results: dict[str, Any] = {}
            for group in groups:
                try:
                    group_name = _ensure_group_name(str(group))
                except KeyError:
                    results[str(group)] = {
                        "ok": False,
                        "group": str(group),
                        "error": {"kind": "not_found", "message": "Unknown data group.", "operation": "load"},
                    }
                    continue
                results[group_name] = _load_group(connection, group_name)
            _response(self, HTTPStatus.MULTI_STATUS if not _group_summary(results)["ok"] else HTTPStatus.OK, _group_summary(results))
            return

        if route == ["data-groups", "save"]:
            groups_payload = body.get("dataGroups")
            if not isinstance(groups_payload, Mapping):
                _response(self, HTTPStatus.BAD_REQUEST, {"ok": False, "error": {"kind": "malformed-request", "message": "dataGroups must be an object."}})
                return
            results: dict[str, Any] = {}
            for group_name in DATA_GROUPS:
                group_payload = groups_payload.get(group_name)
                if not isinstance(group_payload, Mapping):
                    results[group_name] = {
                        "ok": False,
                        "group": group_name,
                        "error": {"kind": "malformed-request", "message": f"{group_name} payload is required.", "operation": "save"},
                    }
                    continue
                validation_errors = _validate_write_payload(group_name, group_payload)
                if validation_errors:
                    results[group_name] = {
                        "ok": False,
                        "group": group_name,
                        "error": {
                            "kind": "malformed-request",
                            "message": "Invalid data-group payload.",
                            "operation": "save",
                            "details": validation_errors,
                        },
                    }
                    continue
                results[group_name] = _write_group(connection, group_name, group_payload["records"])
            _response(self, HTTPStatus.MULTI_STATUS if not _group_summary(results)["ok"] else HTTPStatus.OK, _group_summary(results))
            return

        if route == ["data-groups", "ensure"]:
            groups = body.get("groups") or list(DATA_GROUPS)
            if not isinstance(groups, list):
                _response(self, HTTPStatus.BAD_REQUEST, {"ok": False, "error": {"kind": "malformed-request", "message": "groups must be an array."}})
                return
            results: dict[str, Any] = {}
            for group in groups:
                try:
                    group_name = _ensure_group_name(str(group))
                except KeyError:
                    results[str(group)] = {
                        "ok": False,
                        "group": str(group),
                        "error": {"kind": "not_found", "message": "Unknown data group.", "operation": "ensure"},
                    }
                    continue
                results[group_name] = _ensure_group(connection, group_name)
            _response(self, HTTPStatus.MULTI_STATUS if not _group_summary(results)["ok"] else HTTPStatus.OK, _group_summary(results))
            return

        if route and route[0] == "data-groups" and len(route) == 3:
            try:
                group_name = _ensure_group_name(route[1])
            except KeyError:
                _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Unknown data group."}})
                return
            action = route[2]
            if action == "load":
                result = _load_group(connection, group_name)
                status = HTTPStatus.OK if result.get("ok") else HTTPStatus.BAD_GATEWAY
                _response(self, status, result)
                return
            if action == "ensure":
                result = _ensure_group(connection, group_name)
                status = HTTPStatus.OK if result.get("ok") else HTTPStatus.BAD_GATEWAY
                _response(self, status, result)
                return

        _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Route not found."}})

    def do_PUT(self) -> None:  # noqa: N802
        self._handle_write_like("PUT")

    def do_PATCH(self) -> None:  # noqa: N802
        self._handle_write_like("PATCH")

    def _handle_write_like(self, method: str) -> None:
        parsed = parse.urlparse(self.path)
        route = _split_route(parsed.path)
        try:
            body = _parse_json_body(self)
        except ValueError as exc:
            _response(
                self,
                HTTPStatus.BAD_REQUEST,
                {"ok": False, "error": {"kind": "malformed-request", "message": str(exc)}},
            )
            return
        connection = _connection_from_request(body, self.runtime)
        if route and route[0] == "data-groups" and len(route) == 2:
            try:
                group_name = _ensure_group_name(route[1])
            except KeyError:
                _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Unknown data group."}})
                return
            if not isinstance(body.get("records"), list):
                _response(self, HTTPStatus.BAD_REQUEST, {"ok": False, "error": {"kind": "malformed-request", "message": "records must be an array.", "operation": "save"}})
                return
            result = _write_group(connection, group_name, body["records"])
            status = HTTPStatus.OK if result.get("ok") else HTTPStatus.BAD_GATEWAY
            _response(self, status, result)
            return
        _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Route not found."}})

    def _serve_ui(self, request_path: str) -> None:
        file_path, is_index = _resolve_ui_path(self.runtime, request_path)
        if file_path is None:
            if request_path == "/favicon.ico":
                self.send_response(HTTPStatus.NO_CONTENT)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Route not found."}})
            return
        if not file_path.exists() or not file_path.is_file():
            if is_index:
                _response(
                    self,
                    HTTPStatus.INTERNAL_SERVER_ERROR,
                    {
                        "ok": False,
                        "error": {
                            "kind": "server_error",
                            "message": f"UI entry file is missing: {file_path}",
                        },
                    },
                )
                return
            _response(self, HTTPStatus.NOT_FOUND, {"ok": False, "error": {"kind": "not_found", "message": "Static asset not found."}})
            return

        body = file_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", _guess_content_type(file_path))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def load_runtime_config(config_path: Path | None) -> RuntimeConfig:
    config = _load_json_file(config_path)
    return RuntimeConfig.from_sources(config)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the guardrails management proxy/backend.")
    parser.add_argument("--config", default=str(Path(__file__).with_name("config.example.json")), help="Path to JSON configuration.")
    parser.add_argument("--listen-host", default=None, help="Override the bind host.")
    parser.add_argument("--listen-port", type=int, default=None, help="Override the bind port.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    config_path = Path(args.config) if args.config else None
    runtime = load_runtime_config(config_path)
    if args.listen_host:
      runtime = RuntimeConfig(
          listen_host=args.listen_host,
          listen_port=runtime.listen_port,
          ui_directory=runtime.ui_directory,
          ui_index=runtime.ui_index,
          upstream_host=runtime.upstream_host,
          upstream_port=runtime.upstream_port,
          upstream_verify_ssl=runtime.upstream_verify_ssl,
          upstream_timeout_seconds=runtime.upstream_timeout_seconds,
          upstream_auth_mode=runtime.upstream_auth_mode,
          upstream_username=runtime.upstream_username,
          upstream_password=runtime.upstream_password,
          upstream_token=runtime.upstream_token,
      )
    if args.listen_port:
        runtime = RuntimeConfig(
            listen_host=runtime.listen_host,
            listen_port=args.listen_port,
            ui_directory=runtime.ui_directory,
            ui_index=runtime.ui_index,
            upstream_host=runtime.upstream_host,
            upstream_port=runtime.upstream_port,
            upstream_verify_ssl=runtime.upstream_verify_ssl,
            upstream_timeout_seconds=runtime.upstream_timeout_seconds,
            upstream_auth_mode=runtime.upstream_auth_mode,
            upstream_username=runtime.upstream_username,
            upstream_password=runtime.upstream_password,
            upstream_token=runtime.upstream_token,
        )

    server = ThreadingHTTPServer((runtime.listen_host, runtime.listen_port), ManagementProxyHandler)
    server.runtime_config = runtime  # type: ignore[attr-defined]
    print(
        f"guardrails management proxy listening on http://{runtime.listen_host}:{runtime.listen_port} "
        f"(upstream={runtime.upstream_host}:{runtime.upstream_port}, verify_ssl={runtime.upstream_verify_ssl})"
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
