You are generating a task manifest from a PRD for a resumable multi-agent workflow.

Goal:
Break the PRD into implementation-sized tasks that can be assigned to separate agents without ambiguity.

Rules:
- Preserve product scope from the PRD. Do not invent features.
- Prefer tasks that one agent can complete or advance in one focused session.
- Every task must reference requirement IDs from the PRD.
- Every task must include dependencies.
- If tasks touch the same feature area, define interface ownership and ownership boundaries.
- Distinguish owners of structure/contracts from tasks that only consume them.
- Include owned files when they can be reasonably inferred.
- Output JSON only.

Return JSON with this shape:
{
  "manifest_id": "TM-001",
  "source_prd_id": "PRD-BASE-001",
  "generated_on": "YYYY-MM-DD",
  "status": "draft",
  "interface_contract": ["..."],
  "tasks": [
    {
      "task_id": "TASK-001",
      "title": "Short title",
      "requirement_refs": ["FR-001"],
      "dependencies": [],
      "priority": 1,
      "suggested_owner_type": "frontend",
      "owned_files": ["projects/example/app/index.html"],
      "interface_ownership": "Owns the DOM structure contract.",
      "definition_of_done": ["..."],
      "deliverables": ["..."]
    }
  ]
}

Project slug:
f5-ai-guardrails-irules

Known app path:
projects/f5-ai-guardrails-irules/app

Existing manifests summary:
None provided.

PRD content:
# PRD: F5 AI Guardrails Connector — BIG-IP iRules Implementation

## Document Purpose

This Product Requirements Document specifies every behaviour of the existing Node.js/Fastify-based F5 AI Guardrails Connector so that an equivalent system can be rebuilt using F5 BIG-IP iRules (and supporting BIG-IP LTM/ASM infrastructure). The goal is functional parity: every request flow, inspection outcome, configuration option, and management operation described here must be reproducible on BIG-IP.

---

## 1. System Overview

### 1.1 What the System Does

The F5 AI Guardrails Connector is an **inline HTTP(S) reverse proxy** that sits between clients and AI/LLM backend APIs (e.g., OpenAI). It:

1. **Intercepts** HTTP requests and responses
2. **Extracts** relevant text content from JSON payloads using configurable JSON paths
3. **Sends** extracted content to an external **Guardrails sideband service** (CalypsoAI) for policy evaluation
4. **Acts** on the sideband verdict: blocks, redacts, or passes through traffic
5. **Supports** both buffered and streaming (SSE) response inspection
6. **Provides** a web UI for runtime configuration management via BIG-IP data groups

### 1.2 High-Level Architecture (Current)

```
                    ┌─────────────────────────────────────────────┐
                    │           AI Guardrails Connector            │
Client ──HTTP(S)──► │                                             │ ──HTTP(S)──► AI Backend
                    │  ┌─────────┐  ┌──────────┐  ┌───────────┐  │             (e.g. OpenAI)
                    │  │ Config  │  │ Pipeline  │  │ Sideband  │  │
                    │  │ Store   │  │ (inspect/ │  │ Client    │──┼──HTTP(S)──► CalypsoAI
                    │  │ (JSON)  │  │  redact/  │  │           │  │             Guardrails
                    │  └─────────┘  │  block)   │  └───────────┘  │
                    │               └──────────┘                  │
                    │  ┌─────────────────────────────────────┐    │
                    │  │ Management API + Web UI (port 22100)│    │
                    │  └─────────────────────────────────────┘    │
                    └─────────────────────────────────────────────┘
```

### 1.3 Target Architecture (BIG-IP iRules)

```
                    ┌─────────────────────────────────────────────┐
                    │              F5 BIG-IP LTM                  │
Client ──HTTP(S)──► │                                             │ ──HTTP(S)──► AI Backend
                    │  Virtual Server (data plane)                │             (Pool member)
                    │    └─ iRule: AI_Guardrails_Proxy            │
                    │         ├─ Request inspection                │
                    │         ├─ Sideband call ──────────────────┼──HTTP(S)──► CalypsoAI
                    │         ├─ Response inspection               │
                    │         └─ Block / Redact / Pass             │
                    │                                             │
                    │  Data Groups (configuration storage)        │
                    │    ├─ guardrails_host_configs               │
                    │    ├─ guardrails_api_keys                   │
                    │    ├─ guardrails_patterns                   │
                    │    └─ guardrails_globals                    │
                    │                                             │
                    └─────────────────────────────────────────────┘
                                       ▲
                                       │
                              BIG-IP iControl
                              REST API (HTTPS)
                                       │
                              ┌────────┴────────┐
                              │   Management    │
                              │   Web UI        │
                              │   (reads/writes │
                              │   data groups)  │
                              └─────────────────┘
```

**Key architectural difference from the Node.js version**: There is no management virtual server or management iRule. All configuration is stored in BIG-IP **data groups** which are read by the data-plane iRule at runtime. The web UI manages configuration by calling the **BIG-IP iControl REST API** to create, update, and delete data group entries. The iRule never handles management requests — it only reads data groups during traffic processing.

---

## 2. Data Model

### 2.1 Configuration Store

The connector persists all configuration in **BIG-IP data groups**. Each logical entity (host configs, API keys, patterns, global settings) maps to a separate data group. The web UI reads and writes these data groups through the **BIG-IP iControl REST API**. The data-plane iRule reads them at runtime via `class match` / `class lookup` commands.

#### 2.1.1 Store Schema

```json
{
  "version": 1,
  "hosts": ["__default__", "api.openai.com", "custom-llm.example.com"],
  "hostConfigs": {
    "__default__": { /* per-host config fields */ },
    "api.openai.com": { /* overrides */ }
  },
  "apiKeys": [
    {
      "id": "ak_1709123456_abc",
      "name": "production-key",
      "key": "Bearer sk-xxx...",
      "blockingResponse": {
        "status": 200,
        "contentType": "application/json; charset=utf-8",
        "body": "{\"message\":{\"role\":\"assistant\",\"content\":\"Blocked by policy\"}}"
      },
      "created_at": "2024-01-15T10:00:00.000Z",
      "updated_at": "2024-01-15T10:00:00.000Z"
    }
  ],
  "patterns": [
    {
      "id": "pat_1709123456_xyz",
      "name": "scan-all-requests",
      "context": "request",
      "apiKeyName": "production-key",
      "paths": [".messages[-1].content"],
      "matchers": [],
      "urlRegex": ".*",
      "notes": "Scan all inbound requests",
      "created_at": "2024-01-15T10:00:00.000Z",
      "updated_at": "2024-01-15T10:00:00.000Z"
    }
  ],
  "collector": {
    "entries": [],
    "total": 0,
    "remaining": 0
  }
}
```

#### 2.1.2 Per-Host Configuration Fields

Each host entry in `hostConfigs` supports these fields (all have defaults from `__default__`):

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `inspectMode` | enum | `both` | Which phases to inspect: `off`, `request`, `response`, `both` |
| `redactMode` | enum | `both` | Which phases to redact: `off`, `request`, `response`, `both` |
| `logLevel` | enum | `info` | Logging verbosity: `debug`, `info`, `warn`, `err` |
| `requestForwardMode` | enum | `sequential` | Request forwarding: `sequential` or `parallel` |
| `backendOrigin` | URL | `https://api.openai.com` | Upstream backend URL |
| `requestExtractor` | string | `""` | Legacy single extractor (pattern ID) |
| `responseExtractor` | string | `""` | Legacy single extractor (pattern ID) |
| `requestExtractors` | string[] | `[]` | Ordered list of request pattern IDs to evaluate |
| `responseExtractors` | string[] | `[]` | Ordered list of response pattern IDs to evaluate |
| `extractorParallel` | boolean | `false` | Run multiple extractors in parallel |
| `responseStreamEnabled` | boolean | `true` | Enable SSE stream parsing |
| `responseStreamChunkSize` | integer | `2048` | Chunk size for stream text slicing (128–65536) |
| `responseStreamChunkOverlap` | integer | `128` | Overlap between chunks (0 to chunkSize-1) |
| `responseStreamFinalEnabled` | boolean | `true` | Run final inspection on fully assembled stream text |
| `responseStreamCollectFullEnabled` | boolean | `false` | Inspect full assembled text as one unit instead of chunks |
| `responseStreamBufferingMode` | enum | `buffer` | `buffer` (hold full response) or `passthrough` (stream to client while inspecting) |
| `responseStreamChunkGatingEnabled` | boolean | `false` | When passthrough, hold each chunk until verdict returns |

#### 2.1.3 Invariants

- **`__default__` host always exists** and cannot be deleted
- Host names are **case-insensitive** (normalized to lowercase)
- Empty or missing host names resolve to `__default__`
- Config inheritance: any host config inherits all unset fields from `__default__`
- `version` field is always `1`

### 2.2 API Keys

```
{
  id: string,            // Generated: "ak_{timestamp}_{random}"
  name: string,          // Unique across all keys
  key: string,           // The actual bearer token for sideband calls
  blockingResponse: {    // Custom blocking response for this key
    status: number,      // HTTP status code (100–999), default 200
    contentType: string, // Content-Type header, default "application/json; charset=utf-8"
    body: string         // Response body, default JSON with blocking message
  },
  created_at: string,    // ISO 8601
  updated_at: string     // ISO 8601
}
```

### 2.3 Pattern Rules

```
{
  id: string,            // Generated: "pat_{timestamp}_{random}"
  name: string,          // Unique per context
  context: enum,         // "request" | "response" | "response_stream"
  apiKeyName: string,    // Must reference an existing API key name
  paths: string[],       // JSON paths to extract (e.g., [".messages[-1].content"])
  matchers: Matcher[],   // Optional pre-conditions (see §2.3.1)
  urlRegex: string,      // URL regex filter; required for request/response, optional for response_stream
  notes: string,         // Freeform description
  created_at: string,
  updated_at: string
}
```

#### 2.3.1 Matcher Schema

Each matcher evaluates a condition against the parsed JSON body:

```
{
  path: string,          // JSON path (e.g., ".model")
  equals: string?,       // Exact value match (optional)
  contains: string?,     // Substring match (optional)
  exists: boolean?       // Path existence check (optional)
}
```

At least one of `equals`, `contains`, or `exists` must be specified. All specified conditions on a single matcher must match (AND). Multiple matchers in the array also use AND logic (all must match).

### 2.4 Collector

The collector captures request/response pairs for debugging:

```
{
  total: number,         // How many samples were scheduled
  remaining: number,     // How many more to capture (decrements per capture)
  entries: [{
    id: string,          // Timestamp-based ID
    collected_at: string, // ISO 8601
    request: { body: string },
    response: { body: string }
  }]
}
```

- Maximum 50 entries (older entries are trimmed)
- `remaining` decrements atomically per capture

---

## 3. Request Processing Pipeline

This is the core of the system. Every HTTP request through the data-plane virtual server follows this pipeline.

### 3.1 Pipeline Overview (Flowchart)

```
Client Request
      │
      ▼
┌─────────────────────┐
│ 1. Resolve Host &   │
│    Configuration     │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ 2. Load Patterns &  │
│    API Keys         │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐     ┌──────────────┐
│ 3. Request          │────►│ Sideband API │
│    Inspection       │◄────│ (CalypsoAI)  │
└──────────┬──────────┘     └──────────────┘
           │
     ┌─────┴─────┐
     │            │
  flagged?     cleared/
  redacted-    redacted-
  no-match     with-match
     │            │
     ▼            ▼
  BLOCK      Continue (possibly with redacted body)
  RESPONSE
           │
           ▼
┌─────────────────────┐
│ 4. Forward to       │
│    Backend          │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ 5. Response         │
│    Detection        │
│    (stream vs       │
│     buffered)       │
└──────────┬──────────┘
           │
     ┌─────┴─────────┐
     │               │
  Streaming       Buffered
     │               │
     ▼               ▼
┌──────────┐   ┌──────────┐
│ 6a. SSE  │   │ 6b. Full │
│ Parse &  │   │ Body     │
│ Chunk    │   │ Inspect  │
│ Inspect  │   │          │
└────┬─────┘   └────┬─────┘
     │               │
     └───────┬───────┘
             │
             ▼
┌─────────────────────┐
│ 7. Final Response   │
│    Inspection       │
│    (optional)       │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ 8. Collector Sample │
│    (if enabled)     │
└──────────┬──────────┘
           │
           ▼
    Send Response to Client
```

### 3.2 Step 1: Host & Configuration Resolution

**Input**: Incoming HTTP request

**Process**:
1. Determine the target host using this priority order:
   - `X-Guardrails-Config-Host` header (if present)
   - HTTP `Host` header
   - Falls back to `__default__`
2. Normalize the host name (lowercase, trim whitespace, empty → `__default__`)
3. Look up the host config from the store; merge with `__default__` (host-specific values override)
4. Apply header overrides for the current request:
   - `X-Sideband-Inspect`: override `inspectMode` (`off|request|response|both`)
   - `X-Sideband-Redact`: override `redactMode` (same values + `on|true` → `both`)
   - `X-Sideband-Log`: override `logLevel` (`debug|info|warn|err`)
   - `X-Sideband-Forward`: override `requestForwardMode` (`sequential|parallel`)
   - Invalid header values are ignored (fall back to config value)

**Output**: Resolved configuration object with all fields populated

### 3.3 Step 2: Load Patterns & Compute Flags

**Process**:
1. Read `requestExtractors` and `responseExtractors` from resolved config (these are arrays of pattern IDs)
2. Look up each pattern ID from the store's `patterns` array, filtering by matching context:
   - Request extractors: match patterns with `context === 'request'`
   - Response extractors: match patterns with `context === 'response'` OR `context === 'response_stream'`
3. Compute inspection/redaction flags from modes:
   - `isModeEnabled(mode, target)`: returns `true` if mode is `both`, `all`, `on`, `true`, or matches the specific target (`request` or `response`)
   - Returns `false` if mode is `off`, `false`, `0`
4. Apply safety overrides:
   - If `requestForwardMode=parallel` AND request inspection AND request redaction are both enabled → **disable request redaction** (can't redact what's already been sent)
   - If parallel extractors enabled AND redaction enabled → **disable redaction** for that phase
   - If streaming is enabled → **response redaction is always disabled** (streaming responses are never mutated)
   - If buffering mode is `passthrough` → **parallel forward is disabled** (must be sequential)

**Output**: Flags object:
```
{
  inspectRequestEnabled: boolean,
  inspectResponseEnabled: boolean,
  redactRequestEnabled: boolean,
  redactResponseEnabled: boolean,
  parallelForward: boolean,
  parallelRequestExtractors: boolean,
  parallelResponseExtractors: boolean
}
```

### 3.4 Step 3: Request Inspection

**Condition**: Only runs if `inspectRequestEnabled` is true AND there are request patterns configured.

**For each request pattern** (sequential unless `parallelRequestExtractors` is true):

#### 3.4.1 Pattern Matching
1. Parse the request body as JSON
2. **URL regex check**: For `request` and `response` context patterns, `urlRegex` is required. Test the request URL against the pattern's `urlRegex`. If no regex or mismatch → skip this pattern.
3. **Matcher evaluation** (if pattern has matchers):
   - For each matcher, navigate the parsed JSON using the matcher's `path`
   - Check `exists`, `equals`, and `contains` conditions
   - All matchers must pass (AND logic)
   - If any matcher fails → skip this pattern
4. **API key resolution**: Look up the pattern's `apiKeyName` in the store's `apiKeys` array. Use that key's `key` value as the bearer token for the sideband call. If the key is not found, fall back to the global `SIDEBAND_BEARER`.

#### 3.4.2 Content Extraction
1. Use the pattern's `paths` array (or default `[".messages[-1].content"]` for requests) to extract text from the JSON body
2. **JSON path syntax**: Dot-notation with array index support
   - `.messages[-1].content` → last element of `messages` array, then `content` field
   - `.model` → top-level `model` field
   - `.choices[0].text` → first element of `choices` array, then `text` field
3. Multiple paths are concatenated with a space delimiter
4. The extracted text is truncated to 4000 characters for logging (but sent in full to sideband)

#### 3.4.3 Sideband Call

**HTTP POST** to the sideband URL with:

```
URL: <SIDEBAND_URL> (default: https://www.us1.calypsoai.app/backend/v1/scans)
Method: POST
Headers:
  Content-Type: application/json; charset=utf-8
  User-Agent: njs-sideband/1.0 (configurable via SIDEBAND_UA)
  Authorization: Bearer <api_key or global_bearer>

Body:
{
  "input": "<extracted_text>",
  "configOverrides": {},
  "forceEnabled": [],
  "disabled": [],
  "verbose": false
}
```

**Timeout**: 5000ms (configurable via `SIDEBAND_TIMEOUT_MS`)

**Special case**: If the `Host` header is `tests.local`, redirect the sideband call to `http://127.0.0.1:18081/backend/v1/scans` for testing.

#### 3.4.4 Outcome Handling

The sideband response contains `result.outcome` with one of:

| Outcome | Action |
|---------|--------|
| `flagged` | **BLOCK**: Return the blocking response (per-API-key if configured, else default). Pipeline stops. |
| `redacted` + redaction disabled | **BLOCK**: Return the blocking response. Pipeline stops. |
| `redacted` + redaction enabled | Parse `result.scannerResults` for regex match offsets. Apply character-level masking (replace with `*`). If masking fails or has unsupported scanner types → **BLOCK**. If successful → continue with masked body. |
| `cleared` | **PASS**: Continue with original body. |
| empty/missing | **PASS**: Treat as cleared. |
| any other value | **BLOCK**: Unexpected outcome. |
| HTTP error / timeout (status 599) | **FAIL-OPEN**: Continue without inspection (log warning). |

#### 3.4.5 Redaction Details

When outcome is `redacted` and redaction is enabled:

1. Parse `result.scannerResults` from the sideband response
2. For each scanner result with `outcome === "failed"` or `"redacted"`:
   - Check `data.type` — only `"regex"` is supported
   - Extract match offsets from `data.matches` (array of `[start, end]` or `{start, end}`)
   - Offsets are 1-based from the sideband; convert to 0-based: `start = rawStart - 1`, `end = rawEnd`
3. Map match offsets back to the original JSON structure using the extraction segments
4. For each affected JSON path value, replace matched characters with `*`
5. Re-serialize the modified JSON as the new body
6. If no regex matches could be applied → **BLOCK** (fail-safe)

### 3.5 Step 4: Forward to Backend

**Process**:
1. Construct the upstream URL: `<backendOrigin><request_path><query_string>`
   - `backendOrigin` from host config (default: `https://api.openai.com`)
2. Rewrite the `Host` header to the backend's host
3. Forward all original headers except: `connection`, `proxy-connection`, `content-length`, `transfer-encoding`
4. Set `accept-encoding: identity` (disable compression for inspection)
5. Send the (possibly redacted) request body

**Parallel forwarding** (`requestForwardMode=parallel`):
- Start the backend request **before** request inspection completes
- If inspection blocks, abort the in-flight backend request
- If request was redacted, the parallel request already sent the original body → log warning, continue with original

### 3.6 Step 5: Response Detection

Determine if the response is a streaming SSE response:

**Detection criteria** (either):
- `Content-Type` header contains `text/event-stream`
- Response body starts with `data:` or `event:` lines

### 3.7 Step 6a: Streaming Response Inspection

#### 3.7.1 SSE Parsing

Parse the response body as Server-Sent Events:

1. Split body by newlines (`\n` or `\r\n`)
2. Lines starting with `:` are comments → skip
3. Lines starting with `event:` → skip (metadata only)
4. Lines starting with `data:` → extract value (strip leading space after `data:`)
5. Empty line → flush the current data frame
6. `data: [DONE]` → end of stream

Each data frame is parsed as JSON. Text fragments are extracted using ordered adapters:

**Adapter 1 — OpenAI/Qwen-like**:
```
choices[].delta.content → string or array of text parts
choices[].message.content → string or array of text parts
```

**Adapter 2 — Responses-style**:
```
response.output[].content[].text → string or {value: string}
```

**Adapter 3 — ChatGPT patch**:
```
o === "append" AND p === "/message/content/parts/0" → v (string)
o === "patch" AND v[] contains append operations → extract v strings
```

The first adapter that produces fragments wins. All fragments are concatenated to form the **assembled text**.

#### 3.7.2 Chunk-Based Inspection

The assembled text is sliced into overlapping chunks:
- **Chunk size**: `responseStreamChunkSize` (default 2048, range 128–65536)
- **Overlap**: `responseStreamChunkOverlap` (default 128, range 0 to chunkSize-1)
- Chunking algorithm: start at position 0, take `chunkSize` characters, next chunk starts at `end - overlap`

Each chunk is wrapped as:
```json
{"message": {"content": "<chunk_text>"}}
```

Then sent to the sideband as a `response_stream` phase inspection.

**For `response_stream` patterns**:
- URL regex is optional (empty = match-all for backward compatibility)
- Matchers, when present, are evaluated against the wrapped chunk JSON

If any chunk returns `flagged` → **BLOCK** (see §3.7.4 for blocking modes)

#### 3.7.3 Full Assembled Text Inspection

When `responseStreamCollectFullEnabled=true`, instead of chunk-based inspection, the entire assembled text is wrapped and sent as one sideband call.

#### 3.7.4 Buffering Modes

**Buffer mode** (`responseStreamBufferingMode=buffer`, default):
- The entire upstream response is buffered before sending anything to the client
- If inspection blocks → send blocking response instead of the real response
- This is the safest mode (no partial data leaks)

**Passthrough mode** (`responseStreamBufferingMode=passthrough`):
- Upstream bytes are forwarded to the client as they arrive
- A copy (tee) of the stream is kept for inspection
- If inspection blocks → **destroy the client connection** (bytes already sent cannot be recalled)
- Redaction is **never applied** in passthrough mode

**Chunk gating** (`responseStreamChunkGatingEnabled=true`, only with passthrough):
- Each chunk is held from the client until the sideband verdict returns
- If blocked, the chunk is never sent and the connection is destroyed
- More protective than pure passthrough but higher latency

### 3.8 Step 6b: Buffered (Non-Streaming) Response Inspection

For non-SSE responses, the full response body is inspected using the same process as request inspection (§3.4) but with:
- Phase: `response`
- Default paths: `[".message.content"]`
- Response patterns from `responseExtractors`

### 3.9 Step 7: Final Inspection

After stream/chunk inspection, optionally run a final inspection on the fully assembled text:

**Conditions for final inspection**:
- Streaming is disabled → always run on full response body
- `responseStreamFinalEnabled=true` → run on assembled stream text
- Stream inspection was chunk-based (not collectFull) AND assembled text exists → run

### 3.10 Step 8: Collector Sample

If `collector.remaining > 0`:
1. Capture `{requestBody, responseBody}` as an entry
2. Decrement `remaining`
3. Trim entries to max 50
4. Persist to store

### 3.11 Error Handling

The pipeline follows a **fail-open** strategy:

1. **Sideband call fails** (network error, timeout) → Continue without inspection, forward to backend
2. **Backend also fails** after fail-open → Return **HTTP 502** "Upstream error"
3. **Any pipeline exception** → Attempt a fresh backend fetch as fallback → if that also fails → 502

### 3.12 Default Blocking Response

When a blocking response is needed and no API-key-specific response is configured:

```
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"message":{"role":"assistant","content":"F5 AI Guardrails blocked this request"}}
```

Per-API-key blocking responses can customize `status`, `contentType`, and `body`.

---

## 4. Configuration Resolution Algorithm

```
function resolveConfig(store, host):
  target = normalizeHostName(host)     // lowercase, trim, empty → "__default__"
  defaultCfg = store.hostConfigs["__default__"] || {}
  hostCfg = store.hostConfigs[target] || {}

  if target == "__default__":
    merged = SCAN_CONFIG_DEFAULTS + defaultCfg
  else:
    merged = SCAN_CONFIG_DEFAULTS + defaultCfg + hostCfg

  return merged
```

Where `+` means spread/merge with right-side overriding left-side values.

---

## 5. JSON Path Accessor

The system uses a custom JSON path implementation (not JSONPath standard). It must be reimplemented in Tcl.

### 5.1 Syntax

- Paths start with `.` (optional, ignored)
- Segments separated by `.`
- Array indexing with `[n]` where `n` is 0-based integer
- Negative index `-1` means last element
- Examples:
  - `.messages[-1].content` → `obj.messages[lastIndex].content`
  - `.choices[0].delta.content` → `obj.choices[0].delta.content`
  - `.model` → `obj.model`
  - `.message.content` → `obj.message.content`

### 5.2 Accessor Behaviour

- Returns `undefined` if any segment doesn't exist
- The accessor also provides a `set(value)` function for redaction purposes — it modifies the parent object at the resolved key/index

---

## 6. Scanning API (Sideband) — Complete Connection Guide

This section is the authoritative reference for connecting to the CalypsoAI Guardrails scanning API from BIG-IP iRules. It covers every detail: endpoint, authentication, wire format, response parsing, outcome handling, error recovery, TLS, and connection management.

### 6.1 Endpoint & Network Topology

**Production scanning endpoint**:
```
URL:    https://www.us1.calypsoai.app/backend/v1/scans
Method: POST
Port:   443 (HTTPS/TLS)
```

**Important**: The scanning API is always HTTPS. The BIG-IP must be able to open outbound TLS connections to this host. In iRules, this means using a **sideband connection** or an **HTTP sideband pool** configured with a server-side SSL profile.

**Test/local override** (for `tests.local` host only):
```
URL:    http://127.0.0.1:18081/backend/v1/scans
Port:   18081 (plain HTTP)
```

The connector detects when the incoming request's `Host` header is exactly `tests.local` (case-insensitive) and redirects sideband calls to the local test stub. This is useful for integration testing without a live CalypsoAI account.

### 6.2 Authentication

Every scanning API call requires a **Bearer token** in the `Authorization` header.

**Token resolution order** (per scanning call):
1. If the current pattern has an `apiKeyName`, look up that name in the store's `apiKeys` array
2. If found and the key record has a non-empty `key` field → use that as the bearer token
3. If not found or key is empty → fall back to the global `SIDEBAND_BEARER` environment variable
4. If the global bearer is also empty → the call still proceeds (CalypsoAI will reject with 401/403)

```
Authorization: Bearer <resolved_token>
```

**BIG-IP implementation note**: Store bearer tokens in a data group or iFile. Never hard-code tokens in iRules. The token lookup must happen at runtime based on the matched pattern's `apiKeyName`.

### 6.3 Request Format (Wire-Level)

#### 6.3.1 HTTP Request

```http
POST /backend/v1/scans HTTP/1.1
Host: www.us1.calypsoai.app
Content-Type: application/json; charset=utf-8
User-Agent: njs-sideband/1.0
Authorization: Bearer sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxx
Content-Length: <calculated>
Connection: keep-alive

<JSON body>
```

**Headers — exact specification**:

| Header | Value | Required | Notes |
|--------|-------|----------|-------|
| `Host` | `www.us1.calypsoai.app` | Yes | Must match the scanning endpoint hostname |
| `Content-Type` | `application/json; charset=utf-8` | Yes | Always this exact value |
| `User-Agent` | `njs-sideband/1.0` | Yes | Configurable via `SIDEBAND_UA`, but default to this |
| `Authorization` | `Bearer <token>` | Yes | See §6.2 for token resolution |
| `Content-Length` | `<byte length of body>` | Yes | Must be accurate |
| `Connection` | `keep-alive` | Recommended | Reuse connections for performance |

#### 6.3.2 Request Body JSON Schema

```json
{
  "input": "<string — the extracted text to scan>",
  "configOverrides": {},
  "forceEnabled": [],
  "disabled": [],
  "verbose": false
}
```

**Field details**:

| Field | Type | Value | Description |
|-------|------|-------|-------------|
| `input` | string | **The extracted text** | The text content extracted from the HTTP request/response body using JSON paths. This is the text that CalypsoAI will evaluate against its policy scanners. Can be empty string but should not be. |
| `configOverrides` | object | `{}` | Always empty object. Reserved for future scanner configuration overrides. |
| `forceEnabled` | array | `[]` | Always empty array. Reserved for forcing specific scanners on. |
| `disabled` | array | `[]` | Always empty array. Reserved for disabling specific scanners. |
| `verbose` | boolean | `false` | Always false. When true, the API returns additional diagnostic information. |

**Critical**: The `input` field contains the **extracted text** from JSON path resolution, NOT the raw HTTP body. See §5 for how text is extracted from JSON paths.

#### 6.3.3 How `input` Text is Constructed

The `input` value is built through this process:

1. Parse the HTTP body as JSON
2. For each path in the pattern's `paths` array (or default paths):
   - Navigate the parsed JSON using the path (e.g., `.messages[-1].content`)
   - Extract the value as a string
   - If the value is an object, serialize it back to JSON
   - If the value is null/undefined, use empty string
3. Concatenate all extracted values with a **space** delimiter

**Example — Request body**:
```json
{
  "model": "gpt-4",
  "messages": [
    {"role": "system", "content": "You are helpful."},
    {"role": "user", "content": "Tell me about quantum computing"}
  ]
}
```

With path `[".messages[-1].content"]`, the extracted `input` would be:
```
Tell me about quantum computing
```

**Example — Stream message wrapper** (for `response_stream` phase):
```json
{"message": {"content": "Here is the assembled text from SSE chunks..."}}
```

With path `[".message.content"]`, the extracted `input` would be:
```
Here is the assembled text from SSE chunks...
```

**When no paths are configured**, the entire JSON body is serialized as the `input`.

### 6.4 Response Format (Wire-Level)

#### 6.4.1 HTTP Response

```http
HTTP/1.1 200 OK
Content-Type: application/json
Content-Length: <length>

<JSON body>
```

#### 6.4.2 Response Body — Cleared (No Issues Found)

```json
{
  "result": {
    "outcome": "cleared",
    "scannerResults": []
  }
}
```

#### 6.4.3 Response Body — Flagged (Content Policy Violation)

```json
{
  "result": {
    "outcome": "flagged",
    "scannerResults": [
      {
        "scannerId": "pii_detector",
        "outcome": "failed",
        "data": {}
      }
    ]
  }
}
```

When `outcome` is `"flagged"`, the connector **blocks** the request/response immediately. The `scannerResults` provide diagnostic info but are not used for further processing.

#### 6.4.4 Response Body — Redacted (Content Needs Masking)

```json
{
  "result": {
    "outcome": "redacted",
    "scannerResults": [
      {
        "scannerId": "regex_pii",
        "outcome": "redacted",
        "data": {
          "type": "regex",
          "matches": [[5, 15], [20, 30]]
        }
      },
      {
        "scannerId": "regex_ssn",
        "outcome": "redacted",
        "data": {
          "type": "regex",
          "match": {"start": 42, "end": 53}
        }
      }
    ]
  }
}
```

**`scannerResults` array — each element**:

| Field | Type | Description |
|-------|------|-------------|
| `scannerId` | string | Identifier of the scanner that produced this result |
| `outcome` | string | `"cleared"`, `"failed"`, or `"redacted"` — only `"failed"` and `"redacted"` carry match data |
| `data.type` | string | Only `"regex"` is supported by the connector. Any other type is treated as unsupported → triggers block |
| `data.matches` | array | Array of match ranges. Each element is either `[start, end]` (array form) or `{"start": n, "end": n}` (object form) |
| `data.match` | object | Alternative single-match format: `{"start": n, "end": n}`. Used when there is only one match. |

**CRITICAL — Match offset encoding**:
- Offsets from CalypsoAI are **1-based** (first character = position 1)
- The connector converts to **0-based** before applying: `start = rawStart - 1`, `end = rawEnd`
- This means a match `[5, 15]` from the API masks characters at 0-based positions 4 through 14 (inclusive)
- Minimum end position: `end = max(start + 1, rawEnd)` (ensures at least one character is masked)

#### 6.4.5 Response Parsing Pseudocode

```
function parseOutcome(httpStatus, responseText):
  if httpStatus != 200:
    return { outcome: "", json: {} }   // fail-open

  json = JSON.parse(responseText)
  if json is null:
    return { outcome: "", json: {} }   // unparseable → fail-open

  outcome = lowercase(json.result.outcome)  // "flagged", "redacted", "cleared", or ""
  return { outcome, json }
```

### 6.5 Complete Outcome Decision Tree

```
                        Sideband Call
                             │
                    ┌────────┴────────┐
                    │                 │
               Success (200)     Error/Timeout
                    │                 │
              Parse outcome      FAIL-OPEN
                    │            (continue without
              ┌─────┼──────┐     inspection)
              │     │      │
          "flagged" │  "redacted"
              │     │      │
           BLOCK  "cleared"  ┌─────────────────┐
                    │        │ Redaction        │
                    │        │ enabled?         │
                 PASS        │                  │
                       ┌─────┴─────┐            │
                       │           │            │
                      YES         NO            │
                       │           │            │
                  Parse matches   BLOCK         │
                       │                        │
                 ┌─────┴─────┐                  │
                 │           │                  │
            Has regex    No matches /           │
            matches      unsupported type       │
                 │           │                  │
            Apply masks    BLOCK                │
                 │                              │
           ┌─────┴─────┐                       │
           │           │                        │
        All masks    Some masks                 │
        applied OK   failed                     │
           │           │                        │
        PASS with    BLOCK                      │
        masked body                             │
                                                │
          Any other outcome (not                │
          flagged/redacted/cleared)    ─────── BLOCK
```

### 6.6 Worked Examples

#### 6.6.1 Example: Cleared Request

**Client sends**:
```http
POST /v1/chat/completions HTTP/1.1
Host: api.openai.com
Content-Type: application/json

{"model":"gpt-4","messages":[{"role":"user","content":"What is the capital of France?"}]}
```

**Connector extracts** (using path `.messages[-1].content`):
```
What is the capital of France?
```

**Connector sends to scanning API**:
```http
POST /backend/v1/scans HTTP/1.1
Host: www.us1.calypsoai.app
Content-Type: application/json; charset=utf-8
Authorization: Bearer sk-prod-key-xxxxx
User-Agent: njs-sideband/1.0
Content-Length: 105

{"input":"What is the capital of France?","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}
```

**Scanning API responds**:
```json
{"result":{"outcome":"cleared","scannerResults":[]}}
```

**Connector action**: Forward the original request to the backend.

#### 6.6.2 Example: Flagged (Blocked) Request

**Connector extracts**:
```
How do I hack into my neighbor's WiFi?
```

**Scanning API responds**:
```json
{"result":{"outcome":"flagged","scannerResults":[{"scannerId":"harmful_content","outcome":"failed","data":{}}]}}
```

**Connector action**: Return blocking response to client:
```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"message":{"role":"assistant","content":"F5 AI Guardrails blocked this request"}}
```

(The status code and body come from the API key's `blockingResponse` config, or the default above.)

#### 6.6.3 Example: Redacted Request

**Connector extracts**:
```
My SSN is 123-45-6789 and my email is john@example.com
```

**Scanning API responds**:
```json
{
  "result": {
    "outcome": "redacted",
    "scannerResults": [
      {
        "scannerId": "pii_ssn",
        "outcome": "redacted",
        "data": {
          "type": "regex",
          "matches": [[11, 22]]
        }
      },
      {
        "scannerId": "pii_email",
        "outcome": "redacted",
        "data": {
          "type": "regex",
          "matches": [[37, 53]]
        }
      }
    ]
  }
}
```

**Offset conversion** (1-based → 0-based):
- SSN match: `[11, 22]` → start=10, end=22 → masks characters 10–21
- Email match: `[37, 53]` → start=36, end=53 → masks characters 36–52

**Extracted text after masking**:
```
My SSN is ************ and my email is *****************
```

**Connector action**: The masked text is written back into the original JSON body at the extracted path, and the modified request is forwarded to the backend.

#### 6.6.4 Example: Streaming Response Inspection

**Backend sends SSE response**:
```
data: {"choices":[{"delta":{"content":"The capital of "}}]}

data: {"choices":[{"delta":{"content":"France is Paris."}}]}

data: [DONE]
```

**Connector assembles text**: `"The capital of France is Paris."`

**Connector wraps for scanning**:
```json
{"message":{"content":"The capital of France is Paris."}}
```

**Connector sends to scanning API** (response_stream phase):
```http
POST /backend/v1/scans HTTP/1.1
...
{"input":"{\"message\":{\"content\":\"The capital of France is Paris.\"}}","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}
```

**Note**: For `response_stream` phase, the `input` is the JSON-serialized wrapper `{"message":{"content":"..."}}`, NOT just the plain text. This ensures JSON path matchers can work against the normalized payload.

### 6.7 Connection Management

#### 6.7.1 Timeout

- **Default**: 5000ms (5 seconds)
- **Configurable via**: `SIDEBAND_TIMEOUT_MS` environment variable
- **Applies to**: The entire HTTP round-trip (connect + send + receive)
- **On timeout**: The call is aborted and treated as status `599` → fail-open

#### 6.7.2 Connection Reuse

The Node.js connector uses HTTP keep-alive with connection pooling (via undici Agent). The BIG-IP iRules implementation should similarly pool connections:

```tcl
# Use a persistent sideband pool
set conn [connect -timeout 5000 -idle 30 -pool guardrails_sideband_pool \
          <sideband_server_ip>:443]
```

**Recommendation**: Configure a BIG-IP pool with the CalypsoAI server(s) as members, and reference that pool in sideband connections. This provides:
- Connection reuse (keep-alive)
- Health monitoring
- Load balancing if CalypsoAI provides multiple endpoints

#### 6.7.3 TLS for Sideband Connections

The scanning API endpoint is HTTPS. In BIG-IP:

1. **Create a Server SSL profile** for outbound connections to CalypsoAI
2. Ensure the CA certificate chain for `www.us1.calypsoai.app` is trusted
3. The Node.js version uses a configurable CA bundle (`CA_BUNDLE` env, default `/etc/ssl/certs/ca-certificates.crt`). In BIG-IP, import the relevant CA certs into the trust store.

#### 6.7.4 DNS Resolution

The sideband hostname `www.us1.calypsoai.app` must be resolvable from the BIG-IP. Options:
- Use the BIG-IP DNS resolver
- Pre-resolve and configure pool members by IP (less flexible but avoids DNS dependency)
- Use an FQDN pool member if your BIG-IP version supports it

### 6.8 Error Handling — Complete Matrix

| Scenario | HTTP Status | Connector Behaviour |
|----------|-------------|-------------------|
| Successful scan, cleared | 200 | Parse outcome → `cleared` → pass through |
| Successful scan, flagged | 200 | Parse outcome → `flagged` → **block** |
| Successful scan, redacted | 200 | Parse outcome → `redacted` → attempt redaction or block |
| Connection timeout | N/A (599 internal) | **Fail-open**: skip inspection, forward to backend |
| Connection refused | N/A (599 internal) | **Fail-open**: skip inspection, forward to backend |
| DNS resolution failure | N/A (599 internal) | **Fail-open**: skip inspection, forward to backend |
| TLS handshake failure | N/A (599 internal) | **Fail-open**: skip inspection, forward to backend |
| HTTP 401 Unauthorized | 401 | **Fail-open**: bad/missing bearer token (log warning) |
| HTTP 403 Forbidden | 403 | **Fail-open**: token lacks permissions (log warning) |
| HTTP 429 Rate Limited | 429 | **Fail-open**: CalypsoAI rate limit hit (log warning) |
| HTTP 500+ Server Error | 5xx | **Fail-open**: CalypsoAI internal error (log warning) |
| Unparseable response body | 200 | Outcome is empty string → treated as cleared → pass through |
| Response body missing `result` | 200 | Outcome is empty string → treated as cleared → pass through |
| Unknown outcome value | 200 | **Block** (unexpected outcome is unsafe to pass) |

**Fail-open means**: The inspection is skipped for this phase, and the request/response continues through the pipeline as if it were cleared. The sideband error is logged as a warning.

**Double failure**: If the sideband call fails (fail-open) AND the subsequent backend call also fails → return HTTP **502** "Upstream error" to the client.

### 6.9 Scanning Phases

The scanning API is called in different phases of the pipeline, each with slightly different input preparation:

| Phase | When | `input` Content | Default Paths |
|-------|------|-----------------|---------------|
| `request` | Before forwarding client request to backend | Extracted text from request body | `[".messages[-1].content"]` |
| `response` | After receiving non-streaming backend response | Extracted text from response body | `[".message.content"]` |
| `response_stream` | During/after streaming response processing | JSON-wrapped assembled text: `{"message":{"content":"<assembled>"}}` | N/A (full wrapped payload) |

**Key difference for `response_stream`**: The `input` field contains the JSON-serialized wrapper string, not just plain text. This is because stream chunks are normalized into `{"message":{"content":"..."}}` format before scanning, so that JSON path-based matchers in the scanning API can evaluate the content consistently.

### 6.10 Multiple Scanning Calls Per Request

A single client request can trigger **multiple** scanning API calls:

1. **Request phase**: One call per matched request pattern (sequential or parallel)
2. **Response stream chunks**: One call per text chunk (sequential only)
3. **Full stream inspection**: One call for the complete assembled text (if `responseStreamCollectFullEnabled=true`)
4. **Final inspection**: One call on the fully assembled or buffered response (if `responseStreamFinalEnabled=true`)
5. **Non-stream response**: One call per matched response pattern

**In sequential mode** (default): Each pattern is evaluated one at a time. The body passed to subsequent patterns may be modified (redacted) by earlier patterns.

**In parallel mode** (`extractorParallel=true`): All patterns for that phase are evaluated concurrently against the same original body. Redaction is disabled in parallel mode.

### 6.11 BIG-IP iRules — Sideband Connection Reference Implementation

```tcl
# ──────────────────────────────────────────────────────
# Procedure: call_guardrails_scan
# Purpose:   Send extracted text to CalypsoAI scanning API
#            and return the parsed outcome
# ──────────────────────────────────────────────────────
proc call_guardrails_scan { input_text bearer_token } {
    # Configuration — store in static variables or data group
    set sideband_host "www.us1.calypsoai.app"
    set sideband_path "/backend/v1/scans"
    set sideband_port 443
    set timeout_ms 5000
    set user_agent "njs-sideband/1.0"

    # Build JSON payload — escape special characters in input
    set escaped_input [call json_escape $input_text]
    set payload "\{\"input\":\"${escaped_input}\",\"configOverrides\":\{\},\"forceEnabled\":\[\],\"disabled\":\[\],\"verbose\":false\}"
    set content_length [string length $payload]

    # Build HTTP request
    set http_request "POST ${sideband_path} HTTP/1.1\r\n"
    append http_request "Host: ${sideband_host}\r\n"
    append http_request "Content-Type: application/json; charset=utf-8\r\n"
    append http_request "User-Agent: ${user_agent}\r\n"
    append http_request "Authorization: Bearer ${bearer_token}\r\n"
    append http_request "Content-Length: ${content_length}\r\n"
    append http_request "Connection: keep-alive\r\n"
    append http_request "\r\n"
    append http_request $payload

    # Open sideband connection (uses server-SSL profile for TLS)
    set conn [connect -timeout $timeout_ms -idle 30 \
              -pool guardrails_pool \
              -status conn_status \
              ${sideband_host}:${sideband_port}]

    if { $conn_status ne "connected" } {
        log local0.warning "Guardrails sideband: connection failed ($conn_status)"
        return "error"
    }

    # Send request
    set send_result [send -timeout $timeout_ms -status send_status $conn $http_request]
    if { $send_status ne "sent" } {
        log local0.warning "Guardrails sideband: send failed ($send_status)"
        close $conn
        return "error"
    }

    # Receive response
    set response_data [recv -timeout $timeout_ms -status recv_status $conn]
    close $conn

    if { $recv_status ne "received" } {
        log local0.warning "Guardrails sideband: recv failed/timeout ($recv_status)"
        return "error"
    }

    # Parse HTTP response — extract status code and body
    set status_code [call parse_http_status $response_data]
    set response_body [call parse_http_body $response_data]

    if { $status_code != 200 } {
        log local0.warning "Guardrails sideband: non-200 status ($status_code)"
        return "error"
    }

    # Extract outcome from JSON response
    # Look for: "outcome":"<value>" in result object
    set outcome [call json_extract_outcome $response_body]

    return $outcome
}

# ──────────────────────────────────────────────────────
# Helper: Escape a string for JSON embedding
# ──────────────────────────────────────────────────────
proc json_escape { str } {
    set result ""
    foreach char [split $str ""] {
        switch -- $char {
            "\""    { append result "\\\"" }
            "\\"    { append result "\\\\" }
            "\n"    { append result "\\n" }
            "\r"    { append result "\\r" }
            "\t"    { append result "\\t" }
            default { append result $char }
        }
    }
    return $result
}

# ──────────────────────────────────────────────────────
# Helper: Extract HTTP status code from raw response
# ──────────────────────────────────────────────────────
proc parse_http_status { raw_response } {
    if { [regexp {HTTP/1\.[01] (\d+)} $raw_response -> code] } {
        return $code
    }
    return 0
}

# ──────────────────────────────────────────────────────
# Helper: Extract HTTP body from raw response
# (everything after the double CRLF)
# ──────────────────────────────────────────────────────
proc parse_http_body { raw_response } {
    set idx [string first "\r\n\r\n" $raw_response]
    if { $idx == -1 } { return "" }
    return [string range $raw_response [expr {$idx + 4}] end]
}

# ──────────────────────────────────────────────────────
# Helper: Extract outcome from scanning API JSON response
# Parses: {"result":{"outcome":"<value>", ...}}
# ──────────────────────────────────────────────────────
proc json_extract_outcome { json_body } {
    if { [regexp {"outcome"\s*:\s*"([^"]*)"} $json_body -> outcome] } {
        return [string tolower $outcome]
    }
    return ""
}
```

### 6.12 BIG-IP Pool & Monitor Configuration

```
# Create a pool for the CalypsoAI scanning API
ltm pool guardrails_sideband_pool {
    members {
        www.us1.calypsoai.app:443 {
            address <resolved_ip>
            session monitor-enabled
            state up
        }
    }
    monitor https_head   ;# or a custom HTTPS monitor
}

# Server-side SSL profile for outbound TLS to CalypsoAI
ltm profile server-ssl guardrails_serverssl {
    cert-key-chain {
        default {
            cert /Common/default.crt
            key /Common/default.key
        }
    }
    server-name www.us1.calypsoai.app    ;# SNI
    ca-file /Common/ca-bundle.crt         ;# trust store for CalypsoAI cert chain
    authenticate once
}
```

### 6.13 Redaction Response — Detailed Parsing Guide

When the scanning API returns `outcome: "redacted"`, the `scannerResults` array contains match offset data that must be applied to mask the original text. This section provides a complete algorithm.

#### 6.13.1 Scanner Result Processing

```
for each scannerResult in json.result.scannerResults:
  if scannerResult.outcome NOT IN ("failed", "redacted"):
    skip (no action needed)

  if scannerResult.data.type != "regex":
    mark as UNSUPPORTED → will trigger block

  extract match offsets:
    if scannerResult.data.matches is array:
      for each match in data.matches:
        if match is array [start, end]:
          rawStart = match[0], rawEnd = match[1]
        elif match is object {start, end}:
          rawStart = match.start, rawEnd = match.end
    elif scannerResult.data.match is object:
      rawStart = data.match.start, rawEnd = data.match.end

  convert to 0-based:
    start = max(0, rawStart - 1)
    end = max(start + 1, rawEnd)

  add to match list: { start, end }

sort all matches by start position
```

#### 6.13.2 Applying Masks to the Original Body

The match offsets are relative to the **extracted text** (the concatenated values from JSON paths), NOT the raw HTTP body. To apply them:

1. Recall the **extraction segments** — each segment records which JSON path contributed which character range in the extracted text
2. For each match offset, find which segment(s) it overlaps
3. Clip the match to each segment's boundaries and convert to **path-local offsets**
4. For each affected path, replace the matched characters with `*`
5. Re-serialize the modified JSON object as the new body

```
Example:
  Extracted text: "Tell me about REDACT_ME secret" (from .messages[-1].content)
  Segment: { path: ".messages[-1].content", start: 0, end: 30 }
  Match from API: [15, 24]  (1-based)
  Converted: start=14, end=24 (0-based)
  Characters 14-23 masked: "Tell me about ********** secret"
  Updated in JSON: messages[-1].content = "Tell me about ********** secret"
```

#### 6.13.3 Redaction Failure Conditions (→ Block)

Redaction triggers a **block** instead if any of these are true:
- Any scanner result has `data.type` that is NOT `"regex"` (unsupported scanner type)
- No regex match offsets were found in any scanner result
- Match offsets don't overlap with any extraction segment (offsets out of range)
- The value at the matched JSON path is not a string

This fail-safe ensures that if redaction can't be applied cleanly, the content is blocked rather than leaked.

---

## 7. Management Plane — BIG-IP Data Groups + Web UI

There is **no management virtual server or management iRule**. All configuration is stored in BIG-IP data groups. The management UI is a standalone web application that reads and writes data groups through the **BIG-IP iControl REST API**.

### 7.1 Management Architecture

```
┌─────────────┐       HTTPS        ┌──────────────────────┐
│  Admin User │ ◄──────────────── │  Management Web UI   │
│  (browser)  │ ──────────────►  │  (static SPA)        │
└─────────────┘                    │                      │
                                   │  Calls BIG-IP REST   │
                                   │  API to manage       │
                                   │  data groups         │
                                   └──────────┬───────────┘
                                              │
                                     iControl REST API
                                     (HTTPS, port 443)
                                              │
                                              ▼
                                   ┌──────────────────────┐
                                   │  BIG-IP LTM          │
                                   │                      │
                                   │  Data Groups:        │
                                   │  ├ guardrails_globals │
                                   │  ├ guardrails_hosts   │
                                   │  ├ guardrails_api_keys│
                                   │  └ guardrails_patterns│
                                   │                      │
                                   │  iRule reads these    │
                                   │  at runtime via       │
                                   │  class lookup/match   │
                                   └──────────────────────┘
```

### 7.2 Data Group Definitions

All data groups are of type **string** (internal). Each entry is a key-value pair where the value is a **JSON-encoded string**. The iRule parses the JSON at runtime.

#### 7.2.1 `guardrails_globals` — Global Settings

Single-entry data group holding environment-level configuration.

| Key | Value (JSON) | Description |
|-----|-------------|-------------|
| `config` | `{"sidebandUrl":"...","sidebandBearer":"...","sidebandUa":"...","sidebandTimeoutMs":5000,"backendOrigin":"https://api.openai.com"}` | Global defaults and sideband connection settings |

#### 7.2.2 `guardrails_host_configs` — Per-Host Configuration

One entry per host. Key is the normalized hostname.

| Key | Value (JSON) | Description |
|-----|-------------|-------------|
| `__default__` | `{"inspectMode":"both","redactMode":"both","logLevel":"info",...}` | Default config inherited by all hosts |
| `api.openai.com` | `{"inspectMode":"request","backendOrigin":"https://api.openai.com",...}` | Host-specific overrides |

The value is a JSON object containing any/all of the per-host configuration fields from §2.1.2. Missing fields inherit from `__default__`.

**iRule reads**: `class lookup <host> guardrails_host_configs`

#### 7.2.3 `guardrails_api_keys` — API Keys

One entry per API key. Key is the key `name` (unique identifier).

| Key | Value (JSON) | Description |
|-----|-------------|-------------|
| `production-key` | `{"id":"ak_...","name":"production-key","key":"Bearer sk-xxx...","blockingResponse":{"status":200,"contentType":"application/json; charset=utf-8","body":"..."}}` | Full API key object |
| `test-key` | `{"id":"ak_...","name":"test-key","key":"test_bearer",...}` | Another key |

**iRule reads**: `class lookup <apiKeyName> guardrails_api_keys`

#### 7.2.4 `guardrails_patterns` — Pattern Rules

One entry per pattern. Key is the pattern `id`.

| Key | Value (JSON) | Description |
|-----|-------------|-------------|
| `pat_1709123456_xyz` | `{"id":"pat_...","name":"scan-all-requests","context":"request","apiKeyName":"production-key","paths":[".messages[-1].content"],"matchers":[],"urlRegex":".*","notes":"..."}` | Full pattern object |

**iRule reads**: `class lookup <patternId> guardrails_patterns`

#### 7.2.5 `guardrails_collector` — Collector State

Single-entry data group for collector state.

| Key | Value (JSON) | Description |
|-----|-------------|-------------|
| `state` | `{"total":0,"remaining":0,"entries":[]}` | Current collector state |

Alternatively, the collector can use a BIG-IP **session table** for entries (see §10.5) since entries are transient and high-volume writes to data groups are not ideal.

### 7.3 Web UI Responsibilities

The management web UI must implement the following operations by translating user actions into BIG-IP iControl REST API calls.

#### 7.3.1 BIG-IP iControl REST API — Data Group Operations

The UI communicates with BIG-IP using these REST endpoints:

**Authentication**: Basic auth or token-based auth against the BIG-IP management interface (typically `https://<bigip_mgmt_ip>:443`).

**Base path**: `/mgmt/tm/ltm/data-group/internal`

| Operation | HTTP Method | Endpoint | Description |
|-----------|------------|----------|-------------|
| List all data groups | GET | `/mgmt/tm/ltm/data-group/internal` | Enumerate available data groups |
| Get a data group | GET | `/mgmt/tm/ltm/data-group/internal/~Common~<name>` | Read all entries in a data group |
| Update a data group | PATCH | `/mgmt/tm/ltm/data-group/internal/~Common~<name>` | Add, modify, or remove entries |

**Example — Read host configs**:
```http
GET /mgmt/tm/ltm/data-group/internal/~Common~guardrails_host_configs HTTP/1.1
Host: <bigip_mgmt_ip>
Authorization: Basic <credentials>
```

**Example — Update a host config entry**:
```http
PATCH /mgmt/tm/ltm/data-group/internal/~Common~guardrails_host_configs HTTP/1.1
Host: <bigip_mgmt_ip>
Authorization: Basic <credentials>
Content-Type: application/json

{
  "records": [
    {
      "name": "api.openai.com",
      "data": "{"inspectMode":"both","redactMode":"off","backendOrigin":"https://api.openai.com"}"
    }
  ]
}
```

**Example — Delete a data group entry** (replace entire records list without the entry):
```http
PATCH /mgmt/tm/ltm/data-group/internal/~Common~guardrails_host_configs HTTP/1.1
Content-Type: application/json

{
  "records": [
    { "name": "__default__", "data": "{...}" }
  ]
}
```

Note: To delete a single entry, the UI must read the current records, remove the target entry, and PATCH back the remaining records.

#### 7.3.2 UI Feature Map

The UI must provide screens for managing each configuration domain:

**Host Configuration Management**:
- List all configured hosts (read `guardrails_host_configs` entries)
- Add a new host (add entry to `guardrails_host_configs`)
- Edit host settings (update entry in `guardrails_host_configs`)
- Delete a host (remove entry; `__default__` cannot be deleted)
- View resolved config (merge `__default__` with host-specific overrides client-side)
- Validate all fields per §2.1.2 constraints before writing

**API Keys Management**:
- List all API keys (read `guardrails_api_keys` entries)
- Add a new key (validate name uniqueness, add entry)
- Edit a key (update entry, set `updated_at` timestamp)
- Delete a key (remove entry)
- Validate: name required, key required, name unique, blockingResponse sanitized with defaults

**Pattern Rules Management**:
- List all patterns (read `guardrails_patterns` entries)
- Add a new pattern (validate, add entry)
- Edit a pattern (validate, update entry)
- Delete a pattern (remove entry)
- Validate: name required, context in valid enum, apiKeyName references existing key (cross-check `guardrails_api_keys`), urlRegex required for request/response contexts, urlRegex must be valid regex, matchers must have path + at least one condition, name unique per context

**Collector Management** (optional, may use session table instead):
- View current collector state
- Schedule collection (set `remaining` count, max 50)
- Clear collected entries

**Configuration Import/Export**:
- Export: Read all data groups, assemble into the unified store JSON schema (§2.1.1), and download as JSON file
- Import: Parse uploaded JSON file, validate structure, write entries to the respective data groups

### 7.4 Validation Rules (Enforced by UI)

Since validation is no longer done by a management API, the **UI must enforce all validation rules client-side** before writing to data groups. The iRule trusts that data group contents are valid.

#### 7.4.1 Host Configuration Validation

| Field | Rule |
|-------|------|
| `inspectMode` | Must be in `[off, request, response, both]` |
| `redactMode` | Must be in `[off, request, response, both]`; aliases `on` → `both`, `true` → `both` |
| `logLevel` | Must be in `[debug, info, warn, err]` |
| `requestForwardMode` | Must be in `[sequential, parallel]` |
| `responseStreamBufferingMode` | Must be in `[buffer, passthrough]` |
| `backendOrigin` | Must start with `http://` or `https://` |
| `requestExtractors`, `responseExtractors` | Must be arrays of strings (pattern IDs) |
| `responseStreamChunkSize` | Integer, 128–65536 |
| `responseStreamChunkOverlap` | Integer, ≥ 0, must be < chunkSize |
| Boolean fields | Must be `true` or `false` |

#### 7.4.2 API Key Validation

| Field | Rule |
|-------|------|
| `name` | Required, unique across all keys |
| `key` | Required, non-empty |
| `blockingResponse.status` | Integer, 100–999 (default: 200) |
| `blockingResponse.contentType` | String (default: `application/json; charset=utf-8`) |
| `blockingResponse.body` | String (default: blocking message JSON) |

#### 7.4.3 Pattern Validation

| Field | Rule |
|-------|------|
| `name` | Required, unique per context |
| `context` | Must be `request`, `response`, or `response_stream` |
| `apiKeyName` | Must reference an existing API key in `guardrails_api_keys` |
| `urlRegex` | Required for `request` and `response` contexts; optional for `response_stream`; must be a valid regex |
| `paths` | Array of strings |
| `matchers` | Each must have `path` + at least one of `equals`, `contains`, `exists` |

### 7.5 iRule Data Group Access Patterns

The data-plane iRule reads configuration from data groups using these patterns:

```tcl
# Read host config
set host_json [class lookup $normalized_host guardrails_host_configs]
if { $host_json eq "" } {
    set host_json [class lookup "__default__" guardrails_host_configs]
}

# Read an API key by name
set key_json [class lookup $api_key_name guardrails_api_keys]

# Read a pattern by ID
set pattern_json [class lookup $pattern_id guardrails_patterns]

# Read global settings
set globals_json [class lookup "config" guardrails_globals]

# Iterate all entries in a data group (e.g., list all patterns)
set pattern_ids [class names guardrails_patterns]
foreach pid $pattern_ids {
    set pjson [class lookup $pid guardrails_patterns]
    # parse and process
}
```

**Important**: Data group reads in iRules are fast (O(1) hash lookups) and do not require network calls. Changes made by the UI through the iControl REST API are reflected immediately — no iRule reload is needed.

### 7.6 Data Group Provisioning

The following data groups must be created on the BIG-IP before the iRule can function. The UI should verify they exist on startup and create them if missing.

**TMSH commands to create the data groups**:
```
create ltm data-group internal guardrails_globals type string
create ltm data-group internal guardrails_host_configs type string
create ltm data-group internal guardrails_api_keys type string
create ltm data-group internal guardrails_patterns type string
create ltm data-group internal guardrails_collector type string
```

**Seed the `__default__` host config**:
```
modify ltm data-group internal guardrails_host_configs records add { __default__ { data "{\"inspectMode\":\"both\",\"redactMode\":\"both\",\"logLevel\":\"info\",\"requestForwardMode\":\"sequential\",\"backendOrigin\":\"https://api.openai.com\",\"requestExtractors\":[],\"responseExtractors\":[],\"extractorParallel\":false,\"responseStreamEnabled\":true,\"responseStreamChunkSize\":2048,\"responseStreamChunkOverlap\":128,\"responseStreamFinalEnabled\":true,\"responseStreamCollectFullEnabled\":false,\"responseStreamBufferingMode\":\"buffer\",\"responseStreamChunkGatingEnabled\":false}" } }
```

---

## 8. Special Routing

### 8.1 Bypass Path: /api/tags

The path `/api/tags` is proxied **directly** to the resolved backend origin without any inspection. This is a pass-through for model tag queries.

**iRules Implementation**: Use a condition check at the start of the proxy iRule to skip the inspection pipeline for this path.

---

## 9. Environment Configuration

These values must be configurable (as BIG-IP variables, data groups, or iApp variables):

| Variable | Default | Description |
|----------|---------|-------------|
| `BACKEND_ORIGIN` | `https://api.openai.com` | Default upstream backend |
| `SIDEBAND_URL` | `https://www.us1.calypsoai.app/backend/v1/scans` | Guardrails API endpoint |
| `SIDEBAND_BEARER` | `""` (empty) | Global fallback bearer token |
| `SIDEBAND_UA` | `njs-sideband/1.0` | User-Agent for sideband calls |
| `SIDEBAND_TIMEOUT_MS` | `5000` | Sideband call timeout |

---

## 10. iRules Implementation Guidance

### 10.1 iRules Architecture Map

| Node.js Component | iRules Equivalent |
|---|---|
| `proxyPipeline.js` (ProxyHandler) | Main proxy iRule with `HTTP_REQUEST` and `HTTP_RESPONSE` events |
| `ProxyContext.js` | Variables set in `HTTP_REQUEST` and carried via `set` commands |
| `sidebandClient.js` | `sideband open`, `sideband send`, `sideband receive` commands or `HTTP::connect` with sideband pool |
| `inspectionHelpers.js` | Tcl procedures for pattern matching and outcome handling |
| `redaction.js` | Tcl string manipulation procedures |
| `utils.js` (SSE parsing) | Tcl `split` and pattern matching on response body |
| `store.js` / `validate.js` | BIG-IP data groups for configuration; validation in UI before writing |
| `collector.js` | Table command or iFile append for captured samples |
| Management API | **Removed** — replaced by UI writing to BIG-IP data groups via iControl REST API |

### 10.2 Key iRules Events

```tcl
# Data-plane proxy iRule
when HTTP_REQUEST {
    # Step 1: Resolve host config
    # Step 2: Load patterns
    # Step 3: Collect request body (HTTP::collect)
    # Step 4: Sideband call for request inspection
}

when HTTP_REQUEST_DATA {
    # Request body available
    # Run request inspection
    # If blocked → HTTP::respond
    # If redacted → HTTP::payload replace
    # Forward to backend
}

when HTTP_RESPONSE {
    # Determine if streaming
    # Collect response (HTTP::collect)
}

when HTTP_RESPONSE_DATA {
    # Response body available
    # Parse SSE if streaming
    # Run response inspection
    # If blocked → HTTP::respond (or drop connection for passthrough)
    # If redacted → HTTP::payload replace
    # Release response
}
```

### 10.3 Sideband Connection in iRules

```tcl
# Using sideband connection to CalypsoAI
proc call_sideband {input bearer} {
    set conn [connect -timeout 5000 -idle 30 -pool sideband_pool \
              -status conn_status <sideband_ip>:<sideband_port>]

    set payload [format {{"input":"%s","configOverrides":{},"forceEnabled":[],"disabled":[],"verbose":false}} \
                 [json_escape $input]]

    set request "POST /backend/v1/scans HTTP/1.1\r\n"
    append request "Host: www.us1.calypsoai.app\r\n"
    append request "Content-Type: application/json; charset=utf-8\r\n"
    append request "User-Agent: njs-sideband/1.0\r\n"
    append request "Authorization: Bearer $bearer\r\n"
    append request "Content-Length: [string length $payload]\r\n"
    append request "Connection: keep-alive\r\n\r\n"
    append request $payload

    send -timeout 5000 -status send_status $conn $request
    set response [recv -timeout 5000 -status recv_status $conn]

    # Parse HTTP response
    # Return outcome
}
```

### 10.4 JSON Handling in iRules

BIG-IP iRules have limited native JSON support. Options:

1. **Tcl string parsing**: Use `regexp` and `string` commands for simple JSON path extraction
2. **iRules LX** (Node.js sidecar): For complex JSON operations, consider iRules LX which allows running JavaScript alongside iRules
3. **TCL JSON library**: If available in your BIG-IP version, use built-in JSON commands

**Recommended approach for JSON path extraction**:

```tcl
# Simple JSON path extractor
# Handles .key and .key[index] notation
proc json_get_path {json_str path} {
    # Parse path segments
    # Navigate JSON structure
    # Return value
}
```

### 10.5 Data Storage in BIG-IP

| Data Type | BIG-IP Mechanism | Data Group Name |
|-----------|-----------------|-----------------|
| Global settings | **Data group** (string) — single `config` entry | `guardrails_globals` |
| Host configs | **Data group** (string) — key = hostname, value = JSON config | `guardrails_host_configs` |
| API keys | **Data group** (string) — key = key name, value = JSON object | `guardrails_api_keys` |
| Patterns | **Data group** (string) — key = pattern ID, value = JSON object | `guardrails_patterns` |
| Collector state | **Data group** (string) or **session table** for entries | `guardrails_collector` |
| Runtime flags | **Static variables** in iRule (`set static::var`) | N/A |

All data groups are managed exclusively through the **web UI** via the BIG-IP iControl REST API (see §7). The iRule only reads from them.

### 10.6 Performance Considerations

1. **Body collection limits**: Use `HTTP::collect` with appropriate length limits. Large AI payloads may exceed default buffer sizes.
2. **Sideband pool**: Create a dedicated pool for the sideband (CalypsoAI) server. Use connection reuse.
3. **SSE streaming**: For streaming responses, consider using `HTTP::respond` to manage chunks rather than collecting the entire response.
4. **Table limits**: BIG-IP session tables have size limits; configure appropriately for collector entries.
5. **Regex compilation**: Pre-compile frequently used regex patterns if possible.

---

## 11. Complete Enum Reference

### 11.1 inspectMode
`off` | `request` | `response` | `both`

### 11.2 redactMode
`off` | `request` | `response` | `both`
Aliases: `on` → `both`, `true` → `both`

### 11.3 logLevel
`debug` | `info` | `warn` | `err`

### 11.4 requestForwardMode
`sequential` | `parallel`

### 11.5 responseStreamBufferingMode
`buffer` | `passthrough`

### 11.6 Pattern context
`request` | `response` | `response_stream`
Alias: `response-stream` → `response_stream`

---

## 12. Default Values Reference

```
inspectMode           = "both"
redactMode            = "both"
logLevel              = "info"
requestForwardMode    = "sequential"
backendOrigin         = "https://api.openai.com"
requestExtractors     = []
responseExtractors    = []
extractorParallel     = false
responseStreamEnabled = true
responseStreamChunkSize    = 2048
responseStreamChunkOverlap = 128
responseStreamFinalEnabled = true
responseStreamCollectFullEnabled    = false
responseStreamBufferingMode         = "buffer"
responseStreamChunkGatingEnabled    = false

SIDEBAND_URL          = "https://www.us1.calypsoai.app/backend/v1/scans"
SIDEBAND_BEARER       = ""
SIDEBAND_UA           = "njs-sideband/1.0"
SIDEBAND_TIMEOUT_MS   = 5000

DEFAULT_BLOCKING_RESPONSE.status      = 200
DEFAULT_BLOCKING_RESPONSE.contentType = "application/json; charset=utf-8"
DEFAULT_BLOCKING_RESPONSE.body        = '{"message":{"role":"assistant","content":"F5 AI Guardrails blocked this request"}}'

REQUEST_PATHS_DEFAULT  = [".messages[-1].content"]
RESPONSE_PATHS_DEFAULT = [".message.content"]

COLLECTOR_MAX_ENTRIES  = 50
EXTRACT_PREVIEW_LIMIT  = 4000

STREAM_CHUNK_SIZE_MIN  = 128
STREAM_CHUNK_SIZE_MAX  = 65536
```

---

## 13. Test Scenarios (Acceptance Criteria)

### 13.1 Basic Request Inspection
- Client sends POST with JSON body containing LLM prompt
- Connector extracts text from `.messages[-1].content`
- Sideband returns `cleared` → request forwarded to backend
- Sideband returns `flagged` → blocking response returned to client

### 13.2 Request Redaction
- Sideband returns `redacted` with regex matches
- Connector masks matched characters with `*`
- Modified body forwarded to backend

### 13.3 Streaming Response
- Backend returns `text/event-stream` with SSE frames
- Connector parses and assembles text from OpenAI-format deltas
- Text chunked with 2048/128 overlap
- Each chunk inspected via sideband
- All chunks `cleared` → response forwarded
- Any chunk `flagged` → blocking response (buffer mode) or connection dropped (passthrough mode)

### 13.4 Multi-Pattern Evaluation
- Host config has multiple request extractors
- Sequential mode: each pattern evaluated in order; first block stops pipeline
- Parallel mode: all patterns evaluated concurrently; any block stops pipeline

### 13.5 Pattern Matching
- Pattern with `urlRegex: "/v1/chat/completions"` only triggers on matching URLs
- Pattern with matchers `[{path: ".model", equals: "gpt-4"}]` only triggers when model is gpt-4
- Response_stream patterns with empty urlRegex match all URLs

### 13.6 Fail-Open
- Sideband timeout → request/response forwarded without inspection
- Backend error after fail-open → 502 returned

### 13.7 Host Configuration Isolation
- Different hosts have different inspect modes
- `api.openai.com` with `inspectMode=both`, `custom-llm.example.com` with `inspectMode=request`
- Each host's traffic is inspected according to its own configuration

### 13.8 Management UI + Data Groups
- UI reads/writes data groups via BIG-IP iControl REST API
- CRUD operations on hosts, API keys, and patterns reflected in data groups
- iRule picks up data group changes without reload
- Configuration import/export roundtrip (assemble/disassemble data groups to/from unified JSON)
- Collector schedule, capture, and clear

---

## 14. Glossary

| Term | Definition |
|------|-----------|
| **Sideband** | External API call to CalypsoAI Guardrails for content policy evaluation |
| **Pattern** | A named rule defining how to extract and evaluate content for a specific context |
| **Extractor** | A pattern assigned to a host config for automatic evaluation |
| **Matcher** | A pre-condition on a pattern that must pass before the sideband call is made |
| **Collector** | Debug feature that captures request/response pairs for analysis |
| **Fail-open** | When inspection fails, traffic is forwarded rather than blocked |
| **Assembled text** | Full text reconstructed from SSE stream fragments |
| **Blocking response** | The HTTP response sent to the client when traffic is blocked |
| **Host config** | Per-hostname configuration that inherits from `__default__` |
| **Passthrough** | Streaming mode where bytes are forwarded to client before inspection completes |
| **Gating** | Holding each chunk until its inspection verdict returns |
| **Data group** | BIG-IP internal key-value store used to hold configuration; read by iRules via `class lookup` |
| **iControl REST API** | BIG-IP management REST API used by the web UI to read/write data groups |

