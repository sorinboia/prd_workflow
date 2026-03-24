import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const execFileAsync = promisify(execFile);
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(MODULE_DIR);
const CLI_PATH = path.join(REPO_ROOT, "src", "cli.js");
const PROMPTS_ROOT = path.join(REPO_ROOT, "prompts");
const SCHEMA_DIR = path.join(REPO_ROOT, "schemas");

function required(options, name) {
  const value = options[name];
  if (value === undefined || value === "") {
    throw new Error(`Missing required option --${name}`);
  }
  return value;
}

function cwdRoot() {
  return process.cwd();
}

function nowIso() {
  return new Date().toISOString();
}

function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

function absoluteFromRoot(targetPath) {
  return path.isAbsolute(targetPath) ? targetPath : path.join(cwdRoot(), targetPath);
}

function projectPathFromOptions(options) {
  if (options.project) {
    return absoluteFromRoot(options.project);
  }
  if (options.slug) {
    return path.join(cwdRoot(), "projects", options.slug);
  }
  throw new Error("Either --project or --slug is required");
}

function orchestratorStatePath(projectDir) {
  return path.join(projectDir, "agents", "sessions", "orchestrator-state.json");
}

function packetDir(projectDir) {
  return path.join(projectDir, "agents", "sessions", "worker-packets");
}

function resultDir(projectDir) {
  return path.join(projectDir, "agents", "sessions", "worker-results");
}

function promptArtifactDir(projectDir) {
  return path.join(projectDir, "agents", "sessions", "prompts");
}

async function ensureDir(dirPath) {
  await mkdir(dirPath, { recursive: true });
}

async function exists(targetPath) {
  try {
    await readFile(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJson(filePath, data) {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

let workerResultValidatorPromise = null;

async function execWorkflow(args, cwd = cwdRoot()) {
  const { stdout } = await execFileAsync("node", [CLI_PATH, ...args], {
    cwd,
    env: process.env
  });
  return stdout;
}

async function ensureProjectLayout(projectDir) {
  await ensureDir(path.join(projectDir, "agents", "sessions"));
  await ensureDir(packetDir(projectDir));
  await ensureDir(resultDir(projectDir));
  await ensureDir(promptArtifactDir(projectDir));
}

async function loadState(projectDir) {
  const stateFile = orchestratorStatePath(projectDir);
  if (!(await exists(stateFile))) {
    return null;
  }
  return readJson(stateFile);
}

async function saveState(projectDir, state) {
  state.updated_at = nowIso();
  await writeJson(orchestratorStatePath(projectDir), state);
}

function appendHistory(state, event, detail) {
  state.history.push({
    at: nowIso(),
    event,
    detail
  });
}

async function loadProjectConfig(projectDir) {
  const projectYaml = await readFile(path.join(projectDir, "project.yaml"), "utf8");
  const slugMatch = projectYaml.match(/^slug:\s+(.+)$/m);
  const nameMatch = projectYaml.match(/^name:\s+(.+)$/m);
  const projectIdMatch = projectYaml.match(/^project_id:\s+(.+)$/m);
  return {
    slug: slugMatch ? slugMatch[1].trim() : path.basename(projectDir),
    name: nameMatch ? nameMatch[1].trim() : path.basename(projectDir),
    project_id: projectIdMatch ? projectIdMatch[1].trim() : ""
  };
}

async function loadTasks(projectDir) {
  const dir = path.join(projectDir, "tasks", "task-status");
  const entries = await readdir(dir, { withFileTypes: true });
  const tasks = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }
    tasks.push(await readJson(path.join(dir, entry.name)));
  }
  tasks.sort((left, right) => left.task_id.localeCompare(right.task_id));
  return tasks;
}

async function loadAssignments(projectDir) {
  const dir = path.join(projectDir, "agents", "assignments");
  const entries = await readdir(dir, { withFileTypes: true });
  const assignments = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".yaml")) {
      continue;
    }
    assignments.push({
      assignment_id: entry.name.replace(/\.yaml$/, ""),
      path: path.join(dir, entry.name),
      raw: await readFile(path.join(dir, entry.name), "utf8")
    });
  }
  return assignments;
}

async function compileWorkerResultValidator() {
  if (!workerResultValidatorPromise) {
    workerResultValidatorPromise = (async () => {
      const ajv = new Ajv2020({ allErrors: true });
      addFormats(ajv);
      const schema = await readJson(path.join(SCHEMA_DIR, "worker-result.schema.json"));
      return ajv.compile(schema);
    })();
  }
  return workerResultValidatorPromise;
}

function nextNumericId(existingIds, prefix) {
  let max = 0;
  for (const currentId of existingIds) {
    const match = currentId.match(new RegExp(`^${prefix}-(\\d+)[A-Z]?$`));
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

function nextSessionId(existingSessionIds) {
  const datePart = todayStamp();
  let max = 0;
  for (const sessionId of existingSessionIds) {
    const match = sessionId.match(/^SESSION-\d{4}-\d{2}-\d{2}-(\d+)$/);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `SESSION-${datePart}-${String(max + 1).padStart(3, "0")}`;
}

function nextRunId(existingRunId) {
  if (existingRunId) {
    return existingRunId;
  }
  return `ORCH-${todayStamp()}-001`;
}

async function ensureAssignmentForTask(projectDir, task) {
  if (task.assignment_id) {
    return task.assignment_id;
  }

  const assignments = await loadAssignments(projectDir);
  const tasks = await loadTasks(projectDir);
  const assignmentId = nextNumericId(assignments.map((item) => item.assignment_id), "ASN");
  const sessionId = nextSessionId(tasks.map((item) => item.session_id).filter(Boolean));
  const agentId = `AGENT-AUTO-${task.task_id}`;

  await execWorkflow(
    [
      "assign",
      "create",
      "--project",
      projectDir,
      "--task",
      task.task_id,
      "--assignment-id",
      assignmentId,
      "--agent-id",
      agentId,
      "--agent-role",
      "worker",
      "--session-id",
      sessionId,
      "--constraint",
      "This assignment is orchestrator-managed.",
      "--constraint",
      "Return structured worker results and do not mutate workflow state directly.",
      "--constraint",
      "Respect owned files and interface contracts from the manifest."
    ],
    cwdRoot()
  );

  return assignmentId;
}

async function findSourcePrdPath(projectDir, prdId) {
  const candidateDirs = [path.join(projectDir, "prds", "base"), path.join(projectDir, "prds", "changes")];
  for (const currentDir of candidateDirs) {
    const entries = await readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.includes(`${prdId}-`)) {
        return path.join(currentDir, entry.name);
      }
    }
  }
  return null;
}

async function findManifestExcerpt(projectDir, taskId) {
  const manifestsDir = path.join(projectDir, "tasks", "manifests");
  const entries = await readdir(manifestsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) {
      continue;
    }
    const manifestPath = path.join(manifestsDir, entry.name);
    const content = await readFile(manifestPath, "utf8");
    const matcher = new RegExp(`### ${taskId}:.*?(?=\\n### TASK-|$)`, "s");
    const match = content.match(matcher);
    if (match) {
      return {
        path: manifestPath,
        excerpt: match[0].trim()
      };
    }
  }
  return null;
}

async function renderPromptTemplate(templateName, variables) {
  const template = await readFile(path.join(PROMPTS_ROOT, `${templateName}.md`), "utf8");
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    const value = variables[key];
    if (value === undefined || value === null) {
      return "";
    }
    return Array.isArray(value) ? value.join("\n") : String(value);
  });
}

async function initState(projectDir) {
  const existing = await loadState(projectDir);
  if (existing) {
    return existing;
  }
  const initial = {
    version: 1,
    run_id: nextRunId(),
    project_dir: projectDir,
    status: "idle",
    current_phase: "idle",
    pending_approval: null,
    active_workers: [],
    task_retries: {},
    approvals: [],
    history: [],
    last_validation: null,
    created_at: nowIso(),
    updated_at: nowIso()
  };
  await saveState(projectDir, initial);
  return initial;
}

async function setValidationState(projectDir, state) {
  try {
    await execWorkflow(["validate", "--project", projectDir], cwdRoot());
    await execWorkflow(["state", "refresh", "--project", projectDir], cwdRoot());
    state.last_validation = {
      at: nowIso(),
      status: "passed",
      message: "Project validation passed."
    };
  } catch (error) {
    state.last_validation = {
      at: nowIso(),
      status: "failed",
      message: error.message
    };
    throw error;
  }
}

function pendingApprovalSummary(state) {
  if (!state.pending_approval) {
    return "none";
  }
  return `${state.pending_approval.type} -> ${state.pending_approval.artifact}`;
}

async function writePromptArtifact(projectDir, fileName, content) {
  const outputPath = path.join(promptArtifactDir(projectDir), fileName);
  await writeFile(outputPath, content, "utf8");
  return outputPath;
}

function inferFinalStatus(task, result) {
  if (result.final_status) {
    return result.final_status;
  }
  if (/review|verify|qa|accept/i.test(task.title)) {
    return "review";
  }
  return "done";
}

async function dispatchWorkerPacket(projectDir, state, task) {
  const currentTask = (await loadTasks(projectDir)).find((item) => item.task_id === task.task_id);
  if (!currentTask) {
    throw new Error(`Task ${task.task_id} not found during dispatch`);
  }

  const assignmentId = await ensureAssignmentForTask(projectDir, currentTask);
  const refreshedTask = (await loadTasks(projectDir)).find((item) => item.task_id === task.task_id);
  const prdPath = await findSourcePrdPath(projectDir, refreshedTask.source_prd_id);
  const manifestInfo = await findManifestExcerpt(projectDir, refreshedTask.task_id);
  const resultFile = path.join(resultDir(projectDir), `${refreshedTask.task_id}-${assignmentId}-result.json`);
  const packetFile = path.join(packetDir(projectDir), `${refreshedTask.task_id}-${assignmentId}-packet.json`);

  if (refreshedTask.status === "ready") {
    await execWorkflow(["task", "start", "--project", projectDir, "--task", refreshedTask.task_id], cwdRoot());
  }
  const taskForPacket = (await loadTasks(projectDir)).find((item) => item.task_id === task.task_id);

  const prompt = await renderPromptTemplate("worker-execution/v1", {
    project_dir: projectDir,
    task_id: taskForPacket.task_id,
    assignment_id: assignmentId,
    session_id: taskForPacket.session_id,
    source_prd_path: prdPath ?? "Unavailable",
    manifest_excerpt: manifestInfo ? manifestInfo.excerpt : "Unavailable",
    task_status_json: JSON.stringify(taskForPacket, null, 2),
    expected_result_path: resultFile,
    required_skills: JSON.stringify(taskForPacket.worker_requirements?.required_skills ?? [], null, 2),
    requires_live_validation: taskForPacket.worker_requirements?.requires_live_validation ? "true" : "false",
    validation_instructions: JSON.stringify(taskForPacket.worker_requirements?.validation_instructions ?? [], null, 2),
    target_identifiers: JSON.stringify(taskForPacket.worker_requirements?.target_identifiers ?? [], null, 2)
  });

  const packet = {
    version: 1,
    task_id: taskForPacket.task_id,
    assignment_id: assignmentId,
    session_id: taskForPacket.session_id,
    project_dir: projectDir,
    source_prd_path: prdPath,
    manifest_path: manifestInfo?.path ?? null,
    manifest_excerpt: manifestInfo?.excerpt ?? null,
    task_status: taskForPacket,
    required_skills: taskForPacket.worker_requirements?.required_skills ?? [],
    requires_live_validation: taskForPacket.worker_requirements?.requires_live_validation ?? false,
    validation_instructions: taskForPacket.worker_requirements?.validation_instructions ?? [],
    target_identifiers: taskForPacket.worker_requirements?.target_identifiers ?? [],
    expected_result_path: resultFile,
    result_file: resultFile,
    prompt_template: "worker-execution/v1",
    prompt
  };

  await writeJson(packetFile, packet);
  state.active_workers.push({
    task_id: taskForPacket.task_id,
    assignment_id: assignmentId,
    packet_file: packetFile,
    result_file: resultFile,
    dispatched_at: nowIso(),
    status: "dispatched"
  });
  appendHistory(state, "worker_dispatched", `Dispatched ${taskForPacket.task_id} via ${assignmentId}.`);
}

function parseWorkerResult(raw) {
  const validOutcomes = new Set(["completed", "progress", "blocked", "failed", "handoff_needed"]);
  const validConfidence = new Set(["high", "medium", "low"]);
  if (!validOutcomes.has(raw.outcome)) {
    throw new Error(`Worker result has unsupported outcome ${raw.outcome}`);
  }
  if (!validConfidence.has(raw.confidence ?? "high")) {
    throw new Error(`Worker result has unsupported confidence ${raw.confidence}`);
  }
  if (raw.final_status !== undefined && !new Set(["done", "review"]).has(raw.final_status)) {
    throw new Error(`Worker result has unsupported final_status ${raw.final_status}`);
  }
  return {
    outcome: raw.outcome,
    summary: raw.summary,
    progress_notes: raw.progress_notes,
    artifacts_changed: raw.artifacts_changed,
    next_steps: raw.next_steps,
    blocked_by: raw.blocked_by,
    handoff_recommendation: raw.handoff_recommendation ?? "",
    confidence: raw.confidence ?? "high",
    validation_evidence: raw.validation_evidence ?? [],
    final_status: raw.final_status ?? null
  };
}

async function validateWorkerResultFile(resultFile) {
  const raw = await readJson(resultFile);
  const validate = await compileWorkerResultValidator();
  if (!validate(raw)) {
    throw new Error(`Worker result schema validation failed: ${JSON.stringify(validate.errors)}`);
  }
  return raw;
}

async function retryWorker(projectDir, state, task, worker, result) {
  const retryCount = state.task_retries[task.task_id] ?? 0;
  if (retryCount >= 1) {
    await execWorkflow(
      [
        "task",
        "block",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--reason",
        `Worker failure after retry: ${result.summary}`,
        "--summary",
        result.summary
      ],
      cwdRoot()
    );
    appendHistory(state, "worker_escalated", `Escalated ${task.task_id} after retry exhaustion.`);
    return null;
  }

  state.task_retries[task.task_id] = retryCount + 1;
  const retryPrompt = await renderPromptTemplate("worker-retry/v1", {
    task_id: task.task_id,
    assignment_id: worker.assignment_id,
    previous_summary: result.summary,
    previous_result_json: JSON.stringify(result, null, 2),
    packet_file: worker.packet_file,
    result_file: worker.result_file
  });

  const packet = await readJson(worker.packet_file);
  packet.prompt_template = "worker-retry/v1";
  packet.prompt = retryPrompt;
  packet.retry_count = state.task_retries[task.task_id];
  await writeJson(worker.packet_file, packet);
  appendHistory(state, "worker_retried", `Retried ${task.task_id} after low-confidence or failed result.`);
  return {
    ...worker,
    dispatched_at: nowIso(),
    status: "retry_dispatched"
  };
}

async function applyWorkerResult(projectDir, state, worker) {
  const result = parseWorkerResult(await validateWorkerResultFile(worker.result_file));
  const tasks = await loadTasks(projectDir);
  const task = tasks.find((item) => item.task_id === worker.task_id);
  if (!task) {
    throw new Error(`Task ${worker.task_id} not found while applying worker result`);
  }

  if (result.confidence === "low" || result.outcome === "failed") {
    return retryWorker(projectDir, state, task, worker, result);
  }

  for (const note of result.progress_notes) {
    await execWorkflow(
      [
        "task",
        "update",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--note",
        note
      ],
      cwdRoot()
    );
  }

  for (const artifact of result.artifacts_changed) {
    await execWorkflow(
      [
        "task",
        "update",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--artifact",
        artifact
      ],
      cwdRoot()
    );
  }

  for (const nextStep of result.next_steps) {
    await execWorkflow(
      [
        "task",
        "update",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--next-step",
        nextStep
      ],
      cwdRoot()
    );
  }

  if (result.outcome === "completed") {
    await execWorkflow(
      [
        "task",
        "complete",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--status",
        inferFinalStatus(task, result),
        "--summary",
        result.summary
      ],
      cwdRoot()
    );
    appendHistory(state, "worker_completed", `Completed ${task.task_id}.`);
    return null;
  }

  if (result.outcome === "blocked") {
    await execWorkflow(
      [
        "task",
        "block",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--reason",
        result.blocked_by.length ? result.blocked_by.join(", ") : result.summary,
        "--summary",
        result.summary
      ],
      cwdRoot()
    );
    appendHistory(state, "worker_blocked", `Blocked ${task.task_id}.`);
    return null;
  }

  if (result.outcome === "handoff_needed") {
    const assignments = await loadAssignments(projectDir);
    const tasksAfterUpdate = await loadTasks(projectDir);
    const latestTask = tasksAfterUpdate.find((item) => item.task_id === task.task_id);
    const assignmentId = nextNumericId(assignments.map((item) => item.assignment_id), "ASN");
    const sessionId = nextSessionId(tasksAfterUpdate.map((item) => item.session_id).filter(Boolean));
    await execWorkflow(
      [
        "task",
        "handoff",
        "--project",
        projectDir,
        "--task",
        task.task_id,
        "--assignment-id",
        assignmentId,
        "--agent-id",
        `AGENT-AUTO-${task.task_id}-B`,
        "--agent-role",
        "worker",
        "--session-id",
        sessionId,
        "--summary",
        result.handoff_recommendation || result.summary
      ],
      cwdRoot()
    );
    appendHistory(state, "worker_handoff", `Handed off ${task.task_id} after worker recommendation.`);
    if (latestTask?.status === "in_progress") {
      await execWorkflow(["task", "update", "--project", projectDir, "--task", task.task_id, "--note", result.summary], cwdRoot());
    }
    return null;
  }

  appendHistory(state, "worker_progress", `Recorded progress for ${task.task_id}.`);
  return null;
}

async function processWorkerResults(projectDir, state) {
  const remainingWorkers = [];
  for (const worker of state.active_workers) {
    if (!(await exists(worker.result_file))) {
      remainingWorkers.push(worker);
      continue;
    }
    try {
      const replacementWorker = await applyWorkerResult(projectDir, state, worker);
      if (replacementWorker) {
        remainingWorkers.push(replacementWorker);
      }
    } catch (error) {
      remainingWorkers.push(worker);
      state.status = "worker_result_invalid";
      state.current_phase = "execution";
      appendHistory(state, "worker_result_invalid", `${worker.task_id}: ${error.message}`);
    }
  }
  state.active_workers = remainingWorkers;
}

async function listPendingPackets(projectDir, state) {
  const packets = [];
  for (const worker of state.active_workers) {
    const hasResult = await exists(worker.result_file);
    packets.push({
      task_id: worker.task_id,
      assignment_id: worker.assignment_id,
      packet_file: worker.packet_file,
      result_file: worker.result_file,
      status: hasResult ? "result_ready" : "awaiting_result"
    });
  }
  return packets;
}

async function listApprovalItems(state, projectDir) {
  const approvals = [];
  if (state.pending_approval) {
    approvals.push({
      type: state.pending_approval.type,
      artifact: state.pending_approval.artifact,
      status: "pending"
    });
  }
  const tasks = await loadTasks(projectDir);
  for (const task of tasks.filter((item) => item.status === "review")) {
    approvals.push({
      type: "task_review",
      artifact: task.task_id,
      status: "pending"
    });
  }
  return approvals;
}

async function nextAction(projectDir, state) {
  if (state.pending_approval?.type === "base_prd") {
    return { action: "approve_prd", artifact: state.pending_approval.artifact };
  }
  if (state.pending_approval?.type === "manifest") {
    return { action: "approve_manifest", artifact: state.pending_approval.artifact };
  }

  const pendingPackets = await listPendingPackets(projectDir, state);
  if (pendingPackets.some((item) => item.status === "awaiting_result")) {
    return { action: "run_workers", count: pendingPackets.length };
  }
  if (pendingPackets.some((item) => item.status === "result_ready")) {
    return { action: "process_results", count: pendingPackets.length };
  }

  const tasks = await loadTasks(projectDir);
  const reviewTasks = tasks.filter((item) => item.status === "review").map((item) => item.task_id);
  if (reviewTasks.length) {
    return { action: "approve_task", tasks: reviewTasks };
  }
  if (tasks.length > 0 && tasks.every((item) => new Set(["done", "cancelled"]).has(item.status))) {
    return { action: "complete" };
  }
  return { action: "run_orchestrator" };
}

async function collectRunnableTasks(projectDir, state) {
  const tasks = await loadTasks(projectDir);
  const activeTaskIds = new Set(state.active_workers.map((worker) => worker.task_id));
  const runnable = [];

  for (const task of tasks) {
    if (activeTaskIds.has(task.task_id)) {
      continue;
    }
    if (!new Set(["ready", "in_progress"]).has(task.status)) {
      continue;
    }
    const dependencyTasks = tasks.filter((item) => task.dependencies.includes(item.task_id));
    if (dependencyTasks.some((item) => item.status !== "done")) {
      continue;
    }
    runnable.push(task);
  }

  return runnable;
}

async function syncOrchestratorStatus(projectDir, state) {
  const tasks = await loadTasks(projectDir);
  if (state.pending_approval) {
    return;
  }
  if (state.active_workers.length > 0) {
    state.status = "executing";
    state.current_phase = "execution";
    return;
  }
  if (tasks.some((task) => task.status === "blocked")) {
    state.status = "blocked";
    state.current_phase = "execution";
    return;
  }
  if (tasks.length > 0 && tasks.every((task) => new Set(["done", "cancelled"]).has(task.status))) {
    state.status = "completed";
    state.current_phase = "completed";
    return;
  }
  if (tasks.length > 0 && tasks.every((task) => new Set(["done", "review", "cancelled"]).has(task.status))) {
    state.status = "awaiting_final_approval";
    state.current_phase = "review";
    return;
  }
  state.status = "executing";
  state.current_phase = "execution";
}

export async function orchestrateBootstrap(options) {
  const projectDir = projectPathFromOptions(options);
  const slug = options.slug ?? path.basename(projectDir);
  const name = options.name ?? slug;
  const projectId = options["project-id"] ?? `PROJECT-${slug.toUpperCase()}`;
  const basePrdId = options["base-prd-id"] ?? "PRD-BASE-001";

  if (!(await exists(path.join(projectDir, "project.yaml")))) {
    await execWorkflow(
      ["init", "--slug", slug, "--name", name, "--project-id", projectId, "--base-prd-id", basePrdId],
      cwdRoot()
    );
  }

  await ensureProjectLayout(projectDir);
  const state = await initState(projectDir);
  const prompt = await execWorkflow(
    ["prd", "draft-base", "--project-name", name, "--brief", absoluteFromRoot(required(options, "brief"))],
    cwdRoot()
  );
  const promptPath = await writePromptArtifact(projectDir, `${state.run_id}-base-prd-prompt.md`, prompt);

  state.status = "awaiting_prd_approval";
  state.current_phase = "planning";
  state.pending_approval = {
    type: "base_prd",
    artifact: promptPath,
    approved_file: null,
    requested_at: nowIso()
  };
  appendHistory(state, "bootstrap", `Generated base PRD prompt at ${promptPath}.`);
  await saveState(projectDir, state);
  console.log(`Bootstrap ready. Review prompt at ${promptPath}`);
}

export async function orchestrateApprovePrd(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const prdPath = absoluteFromRoot(required(options, "prd"));
  const prompt = await execWorkflow(
    ["manifest", "propose", "--project", projectDir, "--prd", prdPath],
    cwdRoot()
  );
  const promptPath = await writePromptArtifact(projectDir, `${state.run_id}-manifest-proposal-prompt.md`, prompt);

  state.status = "awaiting_manifest_approval";
  state.current_phase = "planning";
  state.pending_approval = {
    type: "manifest",
    artifact: promptPath,
    approved_file: null,
    requested_at: nowIso(),
    source_prd: prdPath
  };
  state.approvals.push({
    at: nowIso(),
    type: "prd",
    file: prdPath
  });
  appendHistory(state, "prd_approved", `Approved PRD ${prdPath}; generated manifest prompt ${promptPath}.`);
  await saveState(projectDir, state);
  console.log(`PRD approved. Review manifest prompt at ${promptPath}`);
}

export async function orchestrateApproveManifest(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const proposalPath = absoluteFromRoot(required(options, "proposal"));
  const manifestFile = options["manifest-file"] ?? path.basename(proposalPath).replace(/\.json$/, ".md");

  await execWorkflow(
    ["manifest", "apply", "--project", projectDir, "--proposal", proposalPath, "--file", manifestFile],
    cwdRoot()
  );

  const tasks = await loadTasks(projectDir);
  for (const task of tasks.filter((item) => item.status === "ready")) {
    await ensureAssignmentForTask(projectDir, task);
  }

  state.status = "executing";
  state.current_phase = "execution";
  state.pending_approval = null;
  state.active_workers = [];
  state.approvals.push({
    at: nowIso(),
    type: "manifest",
    file: proposalPath
  });
  appendHistory(state, "manifest_approved", `Applied manifest proposal ${proposalPath}.`);
  await setValidationState(projectDir, state);
  await saveState(projectDir, state);
  console.log(`Manifest approved and applied for ${projectDir}`);
}

export async function orchestrateRun(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);

  if (state.pending_approval) {
    console.log(`Execution paused for approval: ${pendingApprovalSummary(state)}`);
    return;
  }

  await setValidationState(projectDir, state);
  await processWorkerResults(projectDir, state);
  if (state.status === "worker_result_invalid") {
    await saveState(projectDir, state);
    console.log(`Orchestrator status: ${state.status}`);
    return;
  }

  let tasks = await loadTasks(projectDir);
  for (const task of tasks.filter((item) => item.status === "todo" && item.dependencies.length > 0)) {
    const dependencyTasks = tasks.filter((item) => task.dependencies.includes(item.task_id));
    if (dependencyTasks.length === task.dependencies.length && dependencyTasks.every((item) => item.status === "done")) {
      await execWorkflow(["task", "ready", "--project", projectDir, "--task", task.task_id], cwdRoot());
    }
  }

  tasks = await loadTasks(projectDir);
  for (const task of tasks.filter((item) => item.status === "ready" && !item.assignment_id)) {
    await ensureAssignmentForTask(projectDir, task);
  }

  const runnable = await collectRunnableTasks(projectDir, state);
  for (const task of runnable) {
    await dispatchWorkerPacket(projectDir, state, task);
  }

  await setValidationState(projectDir, state);
  await syncOrchestratorStatus(projectDir, state);
  await saveState(projectDir, state);
  console.log(`Orchestrator status: ${state.status}`);
}

export async function orchestrateApproveTask(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const taskId = required(options, "task");
  const tasks = await loadTasks(projectDir);
  const task = tasks.find((item) => item.task_id === taskId);
  if (!task) {
    throw new Error(`Unknown task ${taskId}`);
  }
  if (task.status !== "review") {
    throw new Error(`Task ${taskId} is not in review`);
  }

  await execWorkflow(
    [
      "task",
      "complete",
      "--project",
      projectDir,
      "--task",
      taskId,
      "--status",
      "done",
      "--summary",
      options.summary ?? "Approved by orchestrator review gate."
    ],
    cwdRoot()
  );

  appendHistory(state, "task_approved", `Approved review task ${taskId}.`);
  await setValidationState(projectDir, state);
  const latestTasks = await loadTasks(projectDir);
  if (latestTasks.every((item) => new Set(["done", "cancelled"]).has(item.status))) {
    state.status = "completed";
    state.current_phase = "completed";
  } else {
    state.status = "executing";
    state.current_phase = "execution";
  }
  await saveState(projectDir, state);
  console.log(`Approved ${taskId}`);
}

export async function orchestrateStatus(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  console.log(`# Orchestrator`);
  console.log(`Run ID: ${state.run_id}`);
  console.log(`Status: ${state.status}`);
  console.log(`Phase: ${state.current_phase}`);
  console.log(`Pending approval: ${pendingApprovalSummary(state)}`);
  console.log(`Active workers: ${state.active_workers.length}`);
  for (const worker of state.active_workers) {
    console.log(`- ${worker.task_id} -> ${worker.result_file}`);
  }
  if (state.last_validation) {
    console.log(`Last validation: ${state.last_validation.status} at ${state.last_validation.at}`);
  }
}

export async function orchestrateNext(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const next = await nextAction(projectDir, state);
  console.log(JSON.stringify(next, null, 2));
}

export async function orchestratePackets(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const packets = await listPendingPackets(projectDir, state);
  console.log(JSON.stringify(packets, null, 2));
}

export async function orchestratePacket(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const taskId = required(options, "task");
  const packets = await listPendingPackets(projectDir, state);
  const packet = packets.find((item) => item.task_id === taskId);
  if (!packet) {
    throw new Error(`No active packet for ${taskId}`);
  }
  console.log(await readFile(packet.packet_file, "utf8"));
}

export async function orchestrateResults(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const packets = await listPendingPackets(projectDir, state);
  const results = [];
  for (const packet of packets) {
    results.push({
      task_id: packet.task_id,
      result_file: packet.result_file,
      exists: await exists(packet.result_file),
      consumed: !state.active_workers.some((item) => item.task_id === packet.task_id)
    });
  }
  console.log(JSON.stringify(results, null, 2));
}

export async function orchestrateApprovals(options) {
  const projectDir = projectPathFromOptions(options);
  const state = await initState(projectDir);
  const approvals = await listApprovalItems(state, projectDir);
  console.log(JSON.stringify(approvals, null, 2));
}
