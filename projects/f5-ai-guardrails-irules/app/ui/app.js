(() => {
  const PROXY_BASE = "/api/management/v1";
  const DATA_GROUPS = {
    globals: {
      name: "guardrails_globals",
      partition: "Common",
      title: "Globals",
      defaultEntry: () => ({
        name: "config",
        data: JSON.stringify(
          {
            sidebandUrl: "http://10.1.10.5:18081/backend/v1/scans",
            sidebandBearer: "Bearer local-guardrails-token",
            sidebandUa: "njs-sideband/1.0",
            sidebandTimeoutMs: 5000,
            backendOrigin: "http://10.1.10.5:8080",
            virtualServer: "/Common/TestVs",
            backendPool: "/Common/testPool",
            sidebandPool: "/Common/guardrails_sideband_pool"
          },
          null,
          2
        )
      }),
      hints: {
        config: "Store global connector settings under the config record. Additional records are preserved."
      }
    },
    hosts: {
      name: "guardrails_host_configs",
      partition: "Common",
      title: "Host configs",
      defaultEntry: () => ({
        name: "__default__",
        data: JSON.stringify(
          {
            inspectMode: "both",
            redactMode: "both",
            logLevel: "debug",
            requestForwardMode: "sequential",
            backendOrigin: "http://10.1.10.5:8080",
            requestExtractor: "",
            responseExtractor: "",
            requestExtractors: ["request-default"],
            responseExtractors: ["response-default"],
            extractorParallel: false,
            responseStreamEnabled: true,
            responseStreamChunkSize: 2048,
            responseStreamChunkOverlap: 128,
            responseStreamFinalEnabled: true,
            responseStreamCollectFullEnabled: false,
            responseStreamBufferingMode: "buffer",
            responseStreamChunkGatingEnabled: false
          },
          null,
          2
        )
      }),
      hints: {
        "__default__": "The default host config is required and cannot be deleted."
      }
    },
    keys: {
      name: "guardrails_api_keys",
      partition: "Common",
      title: "API keys",
      defaultEntry: () => ({
        name: "new-api-key",
        data: JSON.stringify(
          {
            id: makeId("ak"),
            name: "new-api-key",
            key: "Bearer example-token",
            blockingResponse: {
              status: 200,
              contentType: "application/json; charset=utf-8",
              body: JSON.stringify({ message: { role: "assistant", content: "Blocked by policy" } }, null, 2)
            },
            created_at: nowIso(),
            updated_at: nowIso()
          },
          null,
          2
        )
      }),
      hints: {
        "new-api-key": "Keep the JSON body in blockingResponse sanitized and timestamp updates current."
      }
    },
    patterns: {
      name: "guardrails_patterns",
      partition: "Common",
      title: "Patterns",
      defaultEntry: () => ({
        name: "new-pattern",
        data: JSON.stringify(
          {
            id: makeId("pat"),
            name: "new-pattern",
            context: "request",
            apiKeyName: "local-test-key",
            paths: [".messages[-1].content"],
            matchers: [],
            urlRegex: ".*",
            notes: "New pattern",
            created_at: nowIso(),
            updated_at: nowIso()
          },
          null,
          2
        )
      }),
      hints: {
        "new-pattern": "Pattern JSON must reference an existing API key and use valid regex and matcher structure."
      }
    }
  };

  const GROUP_KEYS = Object.keys(DATA_GROUPS);
  const GROUP_NAMES = GROUP_KEYS.map((groupKey) => DATA_GROUPS[groupKey].name);
  const GROUP_NAME_TO_KEY = Object.fromEntries(
    GROUP_KEYS.map((groupKey) => [DATA_GROUPS[groupKey].name, groupKey])
  );
  const buttonLabels = new WeakMap();

  const state = {
    connection: loadConnection(),
    groups: {
      globals: [],
      hosts: [],
      keys: [],
      patterns: []
    },
    loaded: false,
    pending: {
      global: "",
      groups: Object.fromEntries(GROUP_KEYS.map((groupKey) => [groupKey, ""]))
    },
    proxy: {
      reachable: false,
      basePath: PROXY_BASE,
      upstream: null
    },
    groupStatus: Object.fromEntries(
      GROUP_KEYS.map((groupKey) => [groupKey, { kind: "idle", message: "Not loaded." }])
    )
  };

  const el = (id) => document.getElementById(id);
  const dom = {
    host: el("host"),
    authMode: el("authMode"),
    username: el("username"),
    password: el("password"),
    token: el("token"),
    verifySsl: el("verifySsl"),
    connectBtn: el("connectBtn"),
    syncBtn: el("syncBtn"),
    exportBtn: el("exportBtn"),
    importInput: el("importInput"),
    statusHeading: el("statusHeading"),
    status: el("status"),
    proxySummary: el("proxySummary"),
    requestActivity: el("requestActivity"),
    diagnosticsPanel: el("diagnosticsPanel"),
    diagnosticTitle: el("diagnosticTitle"),
    diagnosticMessage: el("diagnosticMessage"),
    diagnosticMeta: el("diagnosticMeta"),
    globalsList: el("globalsList"),
    hostsList: el("hostsList"),
    keysList: el("keysList"),
    patternsList: el("patternsList"),
    globalsState: el("globalsState"),
    hostsState: el("hostsState"),
    keysState: el("keysState"),
    patternsState: el("patternsState"),
    resolvedHost: el("resolvedHost"),
    resolvedPreview: el("resolvedPreview"),
    recordTemplate: el("recordTemplate")
  };

  function loadConnection() {
    try {
      const raw = localStorage.getItem("guardrails-ui-connection");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function readConnection() {
    return {
      host: dom.host.value.trim(),
      authMode: dom.authMode.value,
      username: dom.username.value.trim(),
      password: dom.password.value,
      token: dom.token.value.trim(),
      verifySsl: dom.verifySsl.value === "true"
    };
  }

  function saveConnection() {
    localStorage.setItem("guardrails-ui-connection", JSON.stringify(readConnection()));
  }

  function applyStoredConnection() {
    dom.host.value = state.connection.host || "";
    dom.authMode.value = state.connection.authMode || "basic";
    dom.username.value = state.connection.username || "";
    dom.password.value = state.connection.password || "";
    dom.token.value = state.connection.token || "";
    dom.verifySsl.value = String(Boolean(state.connection.verifySsl));
    syncAuthModeFields();
  }

  function setStatus(message, kind = "info", heading = "Working") {
    dom.statusHeading.textContent = heading;
    dom.statusHeading.dataset.kind = kind;
    dom.status.textContent = message;
    dom.status.dataset.kind = kind;
  }

  function setRequestActivity(message) {
    dom.requestActivity.textContent = message;
  }

  function setGroupStatus(groupKey, message, kind = "info") {
    state.groupStatus[groupKey] = { message, kind };
    const node = dom[`${groupKey}State`];
    node.textContent = message;
    node.dataset.kind = kind;
  }

  function renderDiagnostic(detail = null) {
    const diagnostic = detail || {
      kind: "idle",
      title: "No diagnostic",
      message: "Structured proxy and validation details will appear here.",
      entries: []
    };
    dom.diagnosticsPanel.dataset.kind = diagnostic.kind;
    dom.diagnosticTitle.textContent = diagnostic.title;
    dom.diagnosticMessage.textContent = diagnostic.message;
    dom.diagnosticMeta.innerHTML = "";
    diagnostic.entries.forEach((entry) => {
      const dt = document.createElement("dt");
      dt.textContent = entry.label;
      const dd = document.createElement("dd");
      dd.textContent = entry.value;
      dom.diagnosticMeta.append(dt, dd);
    });
  }

  function refreshProxySummary(connection = null) {
    const verifySsl =
      connection && typeof connection.verifySsl === "boolean"
        ? connection.verifySsl
        : state.proxy.upstream && typeof state.proxy.upstream.verifySsl === "boolean"
          ? state.proxy.upstream.verifySsl
          : readConnection().verifySsl;
    const availability = state.proxy.reachable ? "reachable" : "not confirmed";
    dom.proxySummary.textContent = `Proxy ${availability} at ${state.proxy.basePath}. Upstream TLS verification is ${verifySsl ? "enabled" : "disabled"}.`;
  }

  function activeProxyBase() {
    return state.proxy.basePath || PROXY_BASE;
  }

  function setGlobalPending(action) {
    state.pending.global = action;
    setRequestActivity(action ? `${action} in flight through same-origin proxy.` : "No request in flight.");
    renderBusyState();
  }

  function setGroupPending(groupKey, action) {
    state.pending.groups[groupKey] = action;
    if (action) {
      setRequestActivity(`${DATA_GROUPS[groupKey].name}: ${action} in flight through same-origin proxy.`);
    } else if (!state.pending.global && !Object.values(state.pending.groups).some(Boolean)) {
      setRequestActivity("No request in flight.");
    }
    renderBusyState();
  }

  function anyPending() {
    return Boolean(state.pending.global || Object.values(state.pending.groups).some(Boolean));
  }

  function groupPending(groupKey) {
    return Boolean(state.pending.global || state.pending.groups[groupKey]);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function makeId(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function safeJsonParse(text) {
    if (!String(text || "").trim()) {
      return { value: {}, errors: [] };
    }
    try {
      return { value: JSON.parse(text), errors: [] };
    } catch (error) {
      return { value: null, errors: [error.message] };
    }
  }

  function decodeDatagroupData(raw) {
    const text = String(raw ?? "");
    if (!text.trim()) return "";
    try {
      const parsed = JSON.parse(text);
      return typeof parsed === "string" ? parsed : formatJson(parsed);
    } catch {
      // BIG-IP string records may arrive with escaped quotes inside a multi-line value.
      const unescaped = text
        .replace(/\\r/g, "\r")
        .replace(/\\n/g, "\n")
        .replace(/\\t/g, "\t")
        .replace(/\\"/g, "\"")
        .replace(/\\\\/g, "\\");
      try {
        const parsed = JSON.parse(unescaped);
        return typeof parsed === "string" ? parsed : formatJson(parsed);
      } catch {
        return unescaped;
      }
    }
  }

  function formatJson(value) {
    return JSON.stringify(value, null, 2);
  }

  function encodeDatagroupData(value) {
    return JSON.stringify(JSON.stringify(value)).slice(1, -1);
  }

  function decodeEditorRecords(records) {
    return records.map((record) => ({
      name: record.name,
      data: decodeDatagroupData(record.data)
    }));
  }

  function buildRequestBody(extra = {}) {
    return {
      connection: readConnection(),
      ...extra
    };
  }

  async function proxyRequest(path, options = {}) {
    const response = await fetch(`${PROXY_BASE}${path}`, {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const text = await response.text();
    let payload = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = {
        ok: false,
        error: {
          kind: "malformed-response",
          message: "Proxy returned non-JSON content."
        }
      };
    }

    if (!response.ok) {
      throw structuredError(payload.error || { kind: "error", message: `Proxy returned HTTP ${response.status}.` }, response.status);
    }
    return payload;
  }

  function structuredError(detail, httpStatus = null) {
    const error = new Error(detail && detail.message ? detail.message : "Request failed.");
    error.details = {
      kind: detail.kind || "error",
      message: detail.message || "Request failed.",
      operation: detail.operation || "",
      group: detail.group || "",
      upstreamStatus: detail.upstreamStatus,
      upstreamUrl: detail.upstreamUrl,
      upstreamBody: detail.upstreamBody,
      details: detail.details,
      httpStatus
    };
    return error;
  }

  function validationError(message, groupName = "") {
    return structuredError(
      {
        kind: "validation",
        message,
        operation: "validate",
        group: groupName
      },
      400
    );
  }

  function firstFailedGroup(summary) {
    if (!summary || !summary.groups) return null;
    for (const groupName of GROUP_NAMES) {
      if (summary.groups[groupName] && summary.groups[groupName].ok === false) {
        return summary.groups[groupName];
      }
    }
    return null;
  }

  function assertGroupSummary(summary, operation) {
    const failure = firstFailedGroup(summary);
    if (failure && failure.error) {
      throw structuredError(failure.error, 207);
    }
    if (summary && summary.ok === false) {
      throw structuredError({ kind: "write", message: `${operation} failed.`, operation }, 500);
    }
  }

  function bigipRecordsToEditor(data) {
    const records = Array.isArray(data.records) ? data.records : [];
    return records.map((record) => ({
      name: record.name || "",
      data: typeof record.data === "string" ? decodeDatagroupData(record.data) : formatJson(record.data ?? {})
    }));
  }

  async function loadProxyConfig({ silent = false } = {}) {
    try {
      const payload = await proxyRequest("/config");
      state.proxy.reachable = true;
      state.proxy.basePath = payload.basePath || PROXY_BASE;
      state.proxy.upstream = payload.upstream || null;
      refreshProxySummary();
      return payload;
    } catch (error) {
      state.proxy.reachable = false;
      refreshProxySummary();
      if (!silent) {
        reportError(error, { heading: "Proxy unavailable" });
      }
      return null;
    }
  }

  async function ensureAllGroups() {
    const summary = await proxyRequest("/data-groups/ensure", {
      method: "POST",
      body: buildRequestBody({ groups: GROUP_NAMES })
    });
    GROUP_NAMES.forEach((groupName) => {
      const groupKey = GROUP_NAME_TO_KEY[groupName];
      const result = summary.groups && summary.groups[groupName];
      if (!result) return;
      setGroupStatus(groupKey, result.ok ? "Exists on BIG-IP." : shortError(result.error), result.ok ? "ok" : "error");
    });
    assertGroupSummary(summary, "ensure");
    return summary;
  }

  async function loadAllGroups() {
    setGlobalPending("Loading data groups");
    setStatus("Ensuring required data groups through the same-origin proxy...", "info", "Connecting");
    try {
      await loadProxyConfig({ silent: true });
      await ensureAllGroups();
      setStatus("Loading all four guardrails data groups through the same-origin proxy...", "info", "Loading");
      const summary = await proxyRequest("/data-groups/load", {
        method: "POST",
        body: buildRequestBody({ groups: GROUP_NAMES })
      });
      assertGroupSummary(summary, "load");
      GROUP_NAMES.forEach((groupName) => {
        const groupKey = GROUP_NAME_TO_KEY[groupName];
        const result = summary.groups[groupName];
        state.groups[groupKey] = bigipRecordsToEditor(result.data || {});
        setGroupStatus(groupKey, `${state.groups[groupKey].length} records loaded.`, "ok");
        if (result.connection) refreshProxySummary(result.connection);
      });
      state.loaded = true;
      renderAll();
      setStatus("Loaded all four data groups through the same-origin management proxy.", "ok", "Connected");
      renderDiagnostic({
        kind: "ok",
        title: "Load complete",
        message: "The browser loaded the guardrails data groups through same-origin proxy routes instead of direct BIG-IP management calls.",
        entries: [
          { label: "Route", value: `${activeProxyBase()}/data-groups/load` },
          { label: "BIG-IP host", value: readConnection().host || "(proxy default)" },
          { label: "Verify SSL", value: String(readConnection().verifySsl) }
        ]
      });
    } finally {
      setGlobalPending("");
    }
  }

  async function loadDatagroup(definition) {
    const result = await proxyRequest(`/data-groups/${definition.name}/load`, {
      method: "POST",
      body: buildRequestBody()
    });
    if (!result.ok) {
      throw structuredError(result.error || { kind: "write", message: `Failed to load ${definition.name}.` }, 502);
    }
    if (result.connection) refreshProxySummary(result.connection);
    return bigipRecordsToEditor(result.data || {});
  }

  async function saveDatagroup(definition, records) {
    const result = await proxyRequest(`/data-groups/${definition.name}`, {
      method: "PUT",
      body: buildRequestBody({ records })
    });
    if (!result.ok) {
      throw structuredError(result.error || { kind: "write", message: `Failed to save ${definition.name}.` }, 502);
    }
    if (result.connection) refreshProxySummary(result.connection);
    return result;
  }

  function cloneRecord(record) {
    return {
      name: uniqueCloneName(record.name),
      data: record.data
    };
  }

  function uniqueCloneName(name) {
    const base = `${name}-copy`;
    let candidate = base;
    let index = 2;
    while (currentNames().has(candidate)) {
      candidate = `${base}-${index++}`;
    }
    return candidate;
  }

  function currentNames() {
    const names = new Set();
    Object.values(state.groups).forEach((group) => {
      group.forEach((record) => {
        if (record.name) names.add(record.name);
      });
    });
    return names;
  }

  function createRecordCard(groupKey, record, index) {
    const template = dom.recordTemplate.content.cloneNode(true);
    const card = template.querySelector(".record-card");
    const keyInput = template.querySelector(".record-key");
    const jsonInput = template.querySelector(".record-json");
    const deleteBtn = template.querySelector(".delete-btn");
    const cloneBtn = template.querySelector(".clone-btn");
    const errors = template.querySelector(".field-errors");
    const hint = template.querySelector(".record-hint");

    keyInput.value = record.name;
    jsonInput.value = record.data;

    if (groupKey === "hosts" && record.name === "__default__") {
      deleteBtn.disabled = true;
      deleteBtn.textContent = "Locked";
    }

    keyInput.addEventListener("input", () => {
      state.groups[groupKey][index].name = keyInput.value;
      if (groupKey === "hosts") updateResolvedPreview();
    });

    jsonInput.addEventListener("input", () => {
      state.groups[groupKey][index].data = jsonInput.value;
      renderCollectionValidation(groupKey);
      if (groupKey === "hosts") updateResolvedPreview();
    });

    deleteBtn.addEventListener("click", () => {
      state.groups[groupKey].splice(index, 1);
      renderCollection(groupKey);
      if (groupKey === "hosts") updateResolvedPreview();
    });

    cloneBtn.addEventListener("click", () => {
      state.groups[groupKey].splice(index + 1, 0, cloneRecord(record));
      renderCollection(groupKey);
      if (groupKey === "hosts") updateResolvedPreview();
    });

    const validation = validateRecord(groupKey, record, index);
    errors.textContent = validation.errors.join("\n");
    hint.textContent = validation.hint || DATA_GROUPS[groupKey].hints?.[record.name] || "";
    card.dataset.valid = validation.errors.length ? "false" : "true";

    return template;
  }

  function renderCollection(groupKey) {
    const container = dom[`${groupKey}List`];
    container.innerHTML = "";
    if (!state.groups[groupKey].length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No records loaded.";
      container.appendChild(empty);
      return;
    }
    state.groups[groupKey].forEach((record, index) => {
      container.appendChild(createRecordCard(groupKey, record, index));
    });
    if (groupKey === "hosts") {
      syncResolvedHostOptions();
      updateResolvedPreview();
    }
  }

  function renderCollectionValidation(groupKey) {
    const container = dom[`${groupKey}List`];
    [...container.querySelectorAll(".record-card")].forEach((card, index) => {
      const record = state.groups[groupKey][index];
      const validation = validateRecord(groupKey, record, index);
      card.dataset.valid = validation.errors.length ? "false" : "true";
      card.querySelector(".field-errors").textContent = validation.errors.join("\n");
      card.querySelector(".record-hint").textContent = validation.hint || DATA_GROUPS[groupKey].hints?.[record.name] || "";
    });
  }

  function validateRecord(groupKey, record, index) {
    const result = { errors: [], hint: "" };
    const name = record.name.trim();
    const parsed = safeJsonParse(record.data);
    if (!name) result.errors.push("Record name is required.");
    if (parsed.errors.length) {
      result.errors.push(`JSON parse error: ${parsed.errors[0]}`);
      return result;
    }
    const value = parsed.value;
    if (groupKey === "hosts") {
      result.errors.push(...validateHostValue(value));
      if (name === "__default__" && index !== 0) {
        result.hint = "Default host config should stay at the top of the list.";
      }
    } else if (groupKey === "keys") {
      result.errors.push(...validateApiKeyValue(value, name));
    } else if (groupKey === "patterns") {
      result.errors.push(...validatePatternValue(value, name));
    } else if (groupKey === "globals") {
      result.errors.push(...validateGlobalsValue(value, name));
    }
    return result;
  }

  function validateGlobalsValue(value, recordName) {
    const errors = [];
    if (recordName === "config") {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        errors.push("config must contain a JSON object.");
      }
      if (value && typeof value === "object" && !Array.isArray(value) && value.backendOrigin && !/^https?:\/\//.test(value.backendOrigin)) {
        errors.push("backendOrigin must start with http:// or https://.");
      }
    }
    return errors;
  }

  function validateHostValue(value) {
    const errors = [];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return ["Host config must be a JSON object."];
    }
    const enums = {
      inspectMode: ["off", "request", "response", "both"],
      redactMode: ["off", "request", "response", "both", "on", "true"],
      logLevel: ["debug", "info", "warn", "err"],
      requestForwardMode: ["sequential", "parallel"],
      responseStreamBufferingMode: ["buffer", "passthrough"]
    };
    Object.entries(enums).forEach(([field, allowed]) => {
      if (value[field] != null && !allowed.includes(String(value[field]))) {
        errors.push(`${field} must be one of ${allowed.join(", ")}.`);
      }
    });
    if (value.redactMode === "on" || value.redactMode === "true") {
      value.redactMode = "both";
    }
    if (value.backendOrigin && !/^https?:\/\//.test(value.backendOrigin)) {
      errors.push("backendOrigin must start with http:// or https://.");
    }
    ["requestExtractors", "responseExtractors"].forEach((field) => {
      if (value[field] != null && !Array.isArray(value[field])) {
        errors.push(`${field} must be an array of strings.`);
      }
      if (Array.isArray(value[field]) && value[field].some((item) => typeof item !== "string")) {
        errors.push(`${field} must contain only strings.`);
      }
    });
    if (
      value.responseStreamChunkSize != null &&
      (!Number.isInteger(value.responseStreamChunkSize) || value.responseStreamChunkSize < 128 || value.responseStreamChunkSize > 65536)
    ) {
      errors.push("responseStreamChunkSize must be an integer from 128 to 65536.");
    }
    if (value.responseStreamChunkOverlap != null) {
      if (!Number.isInteger(value.responseStreamChunkOverlap) || value.responseStreamChunkOverlap < 0) {
        errors.push("responseStreamChunkOverlap must be an integer >= 0.");
      } else if (
        Number.isInteger(value.responseStreamChunkSize) &&
        value.responseStreamChunkOverlap >= value.responseStreamChunkSize
      ) {
        errors.push("responseStreamChunkOverlap must be less than responseStreamChunkSize.");
      }
    }
    Object.keys(value).forEach((field) => {
      if (
        ["extractorParallel", "responseStreamEnabled", "responseStreamFinalEnabled", "responseStreamCollectFullEnabled", "responseStreamChunkGatingEnabled"].includes(field) &&
        typeof value[field] !== "boolean"
      ) {
        errors.push(`${field} must be boolean.`);
      }
    });
    return errors;
  }

  function validateApiKeyValue(value, recordName) {
    const errors = [];
    if (!value || typeof value !== "object" || Array.isArray(value)) return ["API key record must be a JSON object."];
    if (!recordName) errors.push("API key record name is required.");
    if (!value.key || !String(value.key).trim()) errors.push("key is required.");
    if (value.blockingResponse) {
      const response = value.blockingResponse;
      if (response.status != null && (!Number.isInteger(response.status) || response.status < 100 || response.status > 999)) {
        errors.push("blockingResponse.status must be an integer from 100 to 999.");
      }
      if (response.contentType != null && typeof response.contentType !== "string") {
        errors.push("blockingResponse.contentType must be a string.");
      }
      if (response.body != null && typeof response.body !== "string") {
        errors.push("blockingResponse.body must be a string.");
      }
    }
    return errors;
  }

  function validatePatternValue(value, recordName) {
    const errors = [];
    if (!value || typeof value !== "object" || Array.isArray(value)) return ["Pattern record must be a JSON object."];
    const apiNames = new Set(state.groups.keys.map((record) => record.name));
    if (!recordName) errors.push("Pattern record name is required.");
    if (!["request", "response", "response_stream"].includes(value.context)) {
      errors.push("context must be request, response, or response_stream.");
    }
    if (!value.apiKeyName || !apiNames.has(value.apiKeyName)) {
      errors.push("apiKeyName must reference an existing API key.");
    }
    if ((value.context === "request" || value.context === "response") && !String(value.urlRegex || "").trim()) {
      errors.push("urlRegex is required for request and response contexts.");
    }
    if (value.urlRegex != null && String(value.urlRegex).trim()) {
      try {
        new RegExp(value.urlRegex);
      } catch (error) {
        errors.push(`urlRegex must be valid regex: ${error.message}`);
      }
    }
    if (value.paths != null && (!Array.isArray(value.paths) || value.paths.some((item) => typeof item !== "string"))) {
      errors.push("paths must be an array of strings.");
    }
    if (value.matchers != null) {
      if (!Array.isArray(value.matchers)) {
        errors.push("matchers must be an array.");
      } else {
        value.matchers.forEach((matcher, index) => {
          if (!matcher || typeof matcher !== "object" || Array.isArray(matcher)) {
            errors.push(`matchers[${index}] must be an object.`);
            return;
          }
          if (!matcher.path || !String(matcher.path).trim()) {
            errors.push(`matchers[${index}].path is required.`);
          }
          if (!(matcher.equals != null || matcher.contains != null || matcher.exists != null)) {
            errors.push(`matchers[${index}] must define at least one of equals, contains, or exists.`);
          }
        });
      }
    }
    return errors;
  }

  function normalizeGroupRecords(groupKey, records) {
    return records.map((record, index) => {
      const name = String(record.name || "").trim();
      const parsed = safeJsonParse(record.data);
      if (parsed.errors.length) {
        throw validationError(`${DATA_GROUPS[groupKey].name} record ${index + 1} has invalid JSON: ${parsed.errors[0]}`, DATA_GROUPS[groupKey].name);
      }
      const value = parsed.value;
      if (groupKey === "hosts" && (value.redactMode === "on" || value.redactMode === "true")) {
        value.redactMode = "both";
      }
      if (groupKey === "keys") {
        value.name = value.name || name;
        value.id = value.id || makeId("ak");
        value.created_at = value.created_at || nowIso();
        value.updated_at = nowIso();
        if (!value.blockingResponse) {
          value.blockingResponse = {
            status: 200,
            contentType: "application/json; charset=utf-8",
            body: JSON.stringify({ message: { role: "assistant", content: "Blocked by policy" } })
          };
        }
        if (value.blockingResponse.body && typeof value.blockingResponse.body !== "string") {
          value.blockingResponse.body = JSON.stringify(value.blockingResponse.body);
        }
      }
      if (groupKey === "patterns") {
        value.name = value.name || name;
        value.id = value.id || makeId("pat");
        value.created_at = value.created_at || nowIso();
        value.updated_at = nowIso();
      }
      return { name, data: encodeDatagroupData(value) };
    });
  }

  function ensureGroupReadyToSave(groupKey) {
    const names = new Set();
    state.groups[groupKey].forEach((record, index) => {
      const name = record.name.trim();
      if (!name) {
        throw validationError(`${DATA_GROUPS[groupKey].name} record ${index + 1} is missing a name.`, DATA_GROUPS[groupKey].name);
      }
      if (names.has(name)) {
        throw validationError(`${DATA_GROUPS[groupKey].name} contains duplicate record name ${name}.`, DATA_GROUPS[groupKey].name);
      }
      names.add(name);
      const validation = validateRecord(groupKey, record, index);
      if (validation.errors.length) {
        throw validationError(
          `${DATA_GROUPS[groupKey].name} record "${name}" is invalid:\n${validation.errors.join("\n")}`,
          DATA_GROUPS[groupKey].name
        );
      }
    });
  }

  function renderAll() {
    GROUP_KEYS.forEach((groupKey) => renderCollection(groupKey));
    syncResolvedHostOptions();
    updateResolvedPreview();
  }

  async function refreshGroup(groupKey) {
    if (groupPending(groupKey)) return;
    setGroupPending(groupKey, "refresh");
    setGroupStatus(groupKey, "Refreshing through proxy...", "info");
    setStatus(`Refreshing ${DATA_GROUPS[groupKey].name} through the same-origin proxy...`, "info", "Loading");
    try {
      state.groups[groupKey] = await loadDatagroup(DATA_GROUPS[groupKey]);
      renderCollection(groupKey);
      setGroupStatus(groupKey, `${state.groups[groupKey].length} records loaded.`, "ok");
      setStatus(`Refreshed ${DATA_GROUPS[groupKey].name}.`, "ok", "Connected");
      renderDiagnostic({
        kind: "ok",
        title: `${DATA_GROUPS[groupKey].title} refreshed`,
        message: `${DATA_GROUPS[groupKey].name} loaded through the same-origin proxy.`,
        entries: [
          { label: "Group", value: DATA_GROUPS[groupKey].name },
          { label: "Verify SSL", value: String(readConnection().verifySsl) }
        ]
      });
    } catch (error) {
      reportError(error, { heading: "Refresh failed", groupKey });
    } finally {
      setGroupPending(groupKey, "");
    }
  }

  async function saveGroup(groupKey) {
    if (groupPending(groupKey)) return;
    setGroupPending(groupKey, "save");
    setGroupStatus(groupKey, "Validating changes...", "info");
    setStatus(`Validating ${DATA_GROUPS[groupKey].name} before save...`, "info", "Saving");
    try {
      ensureGroupReadyToSave(groupKey);
      const normalized = normalizeGroupRecords(groupKey, state.groups[groupKey]);
      setGroupStatus(groupKey, "Saving through proxy...", "info");
      setStatus(`Saving ${DATA_GROUPS[groupKey].name} through the same-origin proxy...`, "info", "Saving");
      await saveDatagroup(DATA_GROUPS[groupKey], normalized);
      state.groups[groupKey] = decodeEditorRecords(normalized);
      renderCollection(groupKey);
      setGroupStatus(groupKey, "Saved successfully.", "ok");
      setStatus(`Saved ${DATA_GROUPS[groupKey].name}.`, "ok", "Saved");
      renderDiagnostic({
        kind: "ok",
        title: `${DATA_GROUPS[groupKey].title} saved`,
        message: `${DATA_GROUPS[groupKey].name} was written through the same-origin proxy without a direct browser call to BIG-IP.`,
        entries: [
          { label: "Group", value: DATA_GROUPS[groupKey].name },
          { label: "Verify SSL", value: String(readConnection().verifySsl) },
          { label: "Records", value: String(state.groups[groupKey].length) }
        ]
      });
    } catch (error) {
      reportError(error, { heading: "Save failed", groupKey });
    } finally {
      setGroupPending(groupKey, "");
    }
  }

  function syncResolvedHostOptions() {
    const previous = dom.resolvedHost.value;
    dom.resolvedHost.innerHTML = "";
    state.groups.hosts.forEach((record) => {
      const option = document.createElement("option");
      option.value = record.name;
      option.textContent = record.name;
      dom.resolvedHost.appendChild(option);
    });
    if (previous && [...dom.resolvedHost.options].some((option) => option.value === previous)) {
      dom.resolvedHost.value = previous;
    } else if (dom.resolvedHost.options.length) {
      dom.resolvedHost.value = dom.resolvedHost.options[0].value;
    }
  }

  function updateResolvedPreview() {
    const selected = dom.resolvedHost.value;
    const fallback = state.groups.hosts.find((record) => record.name === "__default__") || null;
    const current = state.groups.hosts.find((record) => record.name === selected) || fallback || state.groups.hosts[0] || null;
    const defaultRecord = state.groups.hosts.find((record) => record.name === "__default__") || null;
    if (!current) {
      dom.resolvedPreview.textContent = "{}";
      return;
    }
    const currentValue = safeJsonParse(current.data).value || {};
    const defaultValue = defaultRecord && defaultRecord !== current ? safeJsonParse(defaultRecord.data).value || {} : {};
    dom.resolvedPreview.textContent = formatJson({ ...defaultValue, ...currentValue });
  }

  function addRecord(groupKey) {
    if (groupPending(groupKey)) return;
    state.groups[groupKey].push(DATA_GROUPS[groupKey].defaultEntry());
    renderCollection(groupKey);
    if (groupKey === "hosts") updateResolvedPreview();
    setGroupStatus(groupKey, "Unsaved local changes.", "info");
  }

  function exportAll() {
    const payload = {};
    GROUP_KEYS.forEach((groupKey) => {
      const definition = DATA_GROUPS[groupKey];
      payload[definition.name] = {
        partition: definition.partition,
        type: "string",
        records: state.groups[groupKey]
      };
    });
    const blob = new Blob([formatJson(payload)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "guardrails-data-groups.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setStatus("Exported the current editor state as JSON.", "ok", "Exported");
  }

  async function importAll(file) {
    const text = await file.text();
    const payload = JSON.parse(text);
    GROUP_KEYS.forEach((groupKey) => {
      const definition = DATA_GROUPS[groupKey];
      if (!payload[definition.name] || !Array.isArray(payload[definition.name].records)) {
        throw validationError(`Import file is missing ${definition.name}.`, definition.name);
      }
      state.groups[groupKey] = payload[definition.name].records.map((record) => ({
        name: String(record.name || "").trim(),
        data: typeof record.data === "string" ? decodeDatagroupData(record.data) : formatJson(record.data ?? {})
      }));
      setGroupStatus(groupKey, "Imported locally. Save to write to BIG-IP.", "info");
    });
    renderAll();
    setStatus("Imported JSON into the editor. Save each group to write through the proxy.", "ok", "Imported");
  }

  function shortError(detail) {
    if (!detail) return "Request failed.";
    if (detail.kind === "auth") return "Authentication failed.";
    if (detail.kind === "certificate") return "Upstream TLS verification failed.";
    if (detail.kind === "network") return "BIG-IP was unreachable.";
    if (detail.kind === "malformed-response") return "BIG-IP returned malformed data.";
    if (detail.kind === "malformed-request") return "The proxy rejected the request payload.";
    if (detail.kind === "validation") return "Client-side validation failed.";
    return detail.message || "Request failed.";
  }

  function diagnosticTitle(kind) {
    if (kind === "auth") return "Authentication failure";
    if (kind === "certificate") return "Upstream TLS failure";
    if (kind === "network") return "Network failure";
    if (kind === "malformed-response") return "Malformed BIG-IP response";
    if (kind === "malformed-request") return "Proxy request error";
    if (kind === "validation") return "Validation failure";
    if (kind === "write") return "Write failure";
    return "Request failure";
  }

  function formatInline(value) {
    if (typeof value === "string") return value;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  function reportError(error, { heading = "Attention", groupKey = "" } = {}) {
    const detail = error && error.details
      ? error.details
      : {
          kind: "error",
          message: error.message || "Request failed."
        };
    if (groupKey) {
      setGroupStatus(groupKey, shortError(detail), "error");
    }
    setStatus(detail.message || "Request failed.", "error", heading);
    const entries = [];
    const groupName = detail.group || (groupKey ? DATA_GROUPS[groupKey].name : "");
    if (groupName) entries.push({ label: "Group", value: groupName });
    if (detail.operation) entries.push({ label: "Operation", value: detail.operation });
    if (detail.httpStatus != null) entries.push({ label: "HTTP status", value: String(detail.httpStatus) });
    if (detail.upstreamStatus != null) entries.push({ label: "BIG-IP status", value: String(detail.upstreamStatus) });
    if (detail.upstreamUrl) entries.push({ label: "Upstream URL", value: detail.upstreamUrl });
    if (detail.details) entries.push({ label: "Details", value: formatInline(detail.details) });
    if (detail.upstreamBody != null) entries.push({ label: "Upstream body", value: formatInline(detail.upstreamBody) });
    entries.push({ label: "Proxy route", value: activeProxyBase() });
    entries.push({ label: "Verify SSL", value: String(readConnection().verifySsl) });
    renderDiagnostic({
      kind: detail.kind || "error",
      title: diagnosticTitle(detail.kind),
      message: detail.message || "Request failed.",
      entries
    });
  }

  function captureButtonLabels() {
    document.querySelectorAll("button").forEach((button) => {
      buttonLabels.set(button, button.textContent);
    });
  }

  function renderBusyState() {
    const anyBusy = anyPending();
    dom.connectBtn.disabled = anyBusy;
    dom.syncBtn.disabled = anyBusy;
    dom.exportBtn.disabled = anyBusy;
    dom.importInput.disabled = anyBusy;

    document.querySelectorAll("[data-refresh], [data-add], [data-save]").forEach((button) => {
      const groupKey = button.dataset.refresh || button.dataset.add || button.dataset.save;
      const action = button.dataset.refresh ? "refresh" : button.dataset.save ? "save" : "add";
      const busyAction = state.pending.groups[groupKey];
      const disabled = anyBusy;
      button.disabled = disabled;
      button.setAttribute("aria-busy", String(disabled && action === busyAction));
      if (disabled && action === busyAction) {
        button.textContent = action === "save" ? "Saving..." : action === "refresh" ? "Refreshing..." : "Adding...";
      } else {
        button.textContent = buttonLabels.get(button) || button.textContent;
      }
    });
  }

  function syncAuthModeFields() {
    const tokenMode = dom.authMode.value === "token";
    dom.username.disabled = tokenMode;
    dom.password.disabled = tokenMode;
    dom.token.disabled = !tokenMode;
  }

  function bindEvents() {
    dom.connectBtn.addEventListener("click", async () => {
      try {
        saveConnection();
        await loadAllGroups();
      } catch (error) {
        reportError(error, { heading: "Load failed" });
      }
    });

    dom.syncBtn.addEventListener("click", async () => {
      if (anyPending()) return;
      setGlobalPending("Ensuring objects");
      setStatus("Ensuring required data groups exist through the same-origin proxy...", "info", "Ensuring");
      try {
        await ensureAllGroups();
        setStatus("Confirmed all required data groups exist.", "ok", "Ready");
        renderDiagnostic({
          kind: "ok",
          title: "Ensure complete",
          message: "The same-origin proxy confirmed the four stable data groups exist on BIG-IP.",
          entries: [
            { label: "Route", value: `${activeProxyBase()}/data-groups/ensure` },
            { label: "Verify SSL", value: String(readConnection().verifySsl) }
          ]
        });
      } catch (error) {
        reportError(error, { heading: "Ensure failed" });
      } finally {
        setGlobalPending("");
      }
    });

    dom.exportBtn.addEventListener("click", () => {
      try {
        exportAll();
      } catch (error) {
        reportError(error, { heading: "Export failed" });
      }
    });

    dom.importInput.addEventListener("change", async () => {
      const file = dom.importInput.files && dom.importInput.files[0];
      if (!file) return;
      try {
        await importAll(file);
      } catch (error) {
        reportError(error, { heading: "Import failed" });
      } finally {
        dom.importInput.value = "";
      }
    });

    dom.resolvedHost.addEventListener("change", updateResolvedPreview);

    document.querySelectorAll("[data-refresh]").forEach((button) => {
      button.addEventListener("click", async () => {
        await refreshGroup(button.dataset.refresh);
      });
    });

    document.querySelectorAll("[data-add]").forEach((button) => {
      button.addEventListener("click", () => addRecord(button.dataset.add));
    });

    document.querySelectorAll("[data-save]").forEach((button) => {
      button.addEventListener("click", async () => {
        await saveGroup(button.dataset.save);
      });
    });

    [dom.host, dom.authMode, dom.username, dom.password, dom.token, dom.verifySsl].forEach((input) => {
      input.addEventListener("change", () => {
        saveConnection();
        if (input === dom.authMode) syncAuthModeFields();
        refreshProxySummary();
      });
      input.addEventListener("input", saveConnection);
    });
  }

  function hydrateGroups() {
    GROUP_KEYS.forEach((groupKey) => {
      state.groups[groupKey] = [DATA_GROUPS[groupKey].defaultEntry()];
    });
    renderAll();
  }

  applyStoredConnection();
  captureButtonLabels();
  bindEvents();
  hydrateGroups();
  renderBusyState();
  refreshProxySummary();
  renderDiagnostic();
  setStatus("Ready. Opened from the proxy origin. Load the BIG-IP data groups to start editing.", "info", "Ready");
  loadProxyConfig({ silent: true });
})();
