import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";
import yaml from "js-yaml";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  orchestrateApproveManifest,
  orchestrateApprovals,
  orchestrateApprovePrd,
  orchestrateApproveTask,
  orchestrateBootstrap,
  orchestrateNext,
  orchestratePacket,
  orchestratePackets,
  orchestrateResults,
  orchestrateRun,
  orchestrateStatus
} from "./orchestrator.js";

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.dirname(MODULE_DIR);
const ROOT = process.cwd();
const TASK_STATUSES = new Set([
  "todo",
  "ready",
  "in_progress",
  "blocked",
  "review",
  "done",
  "cancelled"
]);
const ASSIGNMENT_STATUSES = new Set([
  "unassigned",
  "assigned",
  "active",
  "handoff_needed",
  "completed",
  "abandoned"
]);
const TEMPLATE_DIR = path.join(REPO_ROOT, "templates");
const SCHEMA_DIR = path.join(REPO_ROOT, "schemas");
const PROMPTS_ROOT = path.join(REPO_ROOT, "prompts");

function usage() {
  return `
Usage:
  workflow init --slug <slug> --name <name> --project-id <id> [--base-prd-id <id>]
  workflow prd draft-base --project-name <name> --brief <file> [--constraints <file>]
  workflow prd draft-change --base-prd-id <id> --change <file> [--baseline-summary <file>] [--impacted-items <file>]
  workflow manifest propose --project <dir> --prd <file> [--existing-summary <file>]
  workflow manifest apply --project <dir> --proposal <file> [--file <name>]
  workflow assign create --project <dir> --task <id> --assignment-id <id> --agent-id <id> --agent-role <role> --session-id <id>
  workflow task ready --project <dir> --task <id>
  workflow task start --project <dir> --task <id>
  workflow task update --project <dir> --task <id> --note <text> [--artifact <path>] [--next-step <text>]
  workflow task block --project <dir> --task <id> --reason <text> [--summary <text>]
  workflow task handoff --project <dir> --task <id> --assignment-id <id> --agent-id <id> --agent-role <role> --session-id <id> [--summary <text>]
  workflow task complete --project <dir> --task <id> [--status done|review] --summary <text>
  workflow validate --project <dir>
  workflow validate --all
  workflow state refresh --project <dir>
  workflow report --project <dir>
  workflow prompt render --template <name/version> [--vars <json-file>]
  workflow orchestrate bootstrap --slug <slug> --name <name> --project-id <id> --brief <file> [--base-prd-id <id>]
  workflow orchestrate approve-prd --project <dir> --prd <file>
  workflow orchestrate approve-manifest --project <dir> --proposal <file> [--manifest-file <name>]
  workflow orchestrate run --project <dir>
  workflow orchestrate approve-task --project <dir> --task <id> [--summary <text>]
  workflow orchestrate status --project <dir>
  workflow orchestrate next --project <dir>
  workflow orchestrate packets --project <dir>
  workflow orchestrate packet --project <dir> --task <id>
  workflow orchestrate results --project <dir>
  workflow orchestrate approvals --project <dir>
`;
}

function parseArgs(argv) {
  const positionals = [];
  const options = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }

    const key = token.slice(2);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      options[key] = true;
      continue;
    }

    if (options[key] === undefined) {
      options[key] = value;
    } else if (Array.isArray(options[key])) {
      options[key].push(value);
    } else {
      options[key] = [options[key], value];
    }
    index += 1;
  }

  return { positionals, options };
}

function required(options, name) {
  const value = options[name];
  if (value === undefined || value === "") {
    throw new Error(`Missing required option --${name}`);
  }
  return value;
}

function listify(value, { splitCommas = true } = {}) {
  if (value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    if (splitCommas) {
      return value.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean);
    }
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (splitCommas) {
    return String(value).split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [String(value).trim()].filter(Boolean);
}

function nowIso() {
  return new Date().toISOString();
}

async function exists(targetPath) {
  try {
    await readFile(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(dirPath) {
  await mkdir(dirPath, { recursive: true });
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJson(filePath, data) {
  await writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

async function readYaml(filePath) {
  return yaml.load(await readFile(filePath, "utf8"), { schema: yaml.JSON_SCHEMA });
}

async function writeYaml(filePath, data) {
  await writeFile(filePath, yaml.dump(data, { lineWidth: 120, noRefs: true }), "utf8");
}

function slugToTitle(slug) {
  return slug.split("-").filter(Boolean).map((chunk) => chunk[0].toUpperCase() + chunk.slice(1)).join(" ");
}

function projectPath(projectArg) {
  if (!projectArg) {
    throw new Error("Project path is required");
  }
  return path.isAbsolute(projectArg) ? projectArg : path.join(ROOT, projectArg);
}

function taskStatusPath(projectDir, taskId) {
  return path.join(projectDir, "tasks", "task-status", `${taskId}.json`);
}

function assignmentPath(projectDir, assignmentId) {
  return path.join(projectDir, "agents", "assignments", `${assignmentId}.yaml`);
}

async function loadTask(projectDir, taskId) {
  return readJson(taskStatusPath(projectDir, taskId));
}

async function saveTask(projectDir, task) {
  await writeJson(taskStatusPath(projectDir, task.task_id), task);
}

async function loadAssignment(projectDir, assignmentId) {
  return readYaml(assignmentPath(projectDir, assignmentId));
}

async function saveAssignment(projectDir, assignment) {
  await writeYaml(assignmentPath(projectDir, assignment.assignment_id), assignment);
}

async function loadProjectState(projectDir) {
  return readJson(path.join(projectDir, "state", "project-state.json"));
}

async function saveProjectState(projectDir, state) {
  await writeJson(path.join(projectDir, "state", "project-state.json"), state);
}

async function loadProjectConfig(projectDir) {
  return readYaml(path.join(projectDir, "project.yaml"));
}

async function saveProjectConfig(projectDir, config) {
  await writeYaml(path.join(projectDir, "project.yaml"), config);
}

async function findProjectDirs() {
  const projectsDir = path.join(ROOT, "projects");
  const entries = await readdir(projectsDir, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(projectsDir, entry.name));
}

async function loadAllTasks(projectDir) {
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

async function loadAllAssignments(projectDir) {
  const dir = path.join(projectDir, "agents", "assignments");
  const entries = await readdir(dir, { withFileTypes: true });
  const assignments = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".yaml")) {
      continue;
    }
    assignments.push(await readYaml(path.join(dir, entry.name)));
  }
  assignments.sort((left, right) => left.assignment_id.localeCompare(right.assignment_id));
  return assignments;
}

function normalizeTaskProposal(proposalTask, sourcePrdId, createdAt) {
  return {
    task_id: proposalTask.task_id,
    title: proposalTask.title,
    source_prd_id: sourcePrdId,
    requirement_refs: proposalTask.requirement_refs ?? [],
    dependencies: proposalTask.dependencies ?? [],
    status: proposalTask.status ?? (proposalTask.dependencies?.length ? "todo" : "ready"),
    priority: proposalTask.priority,
    agent_id: "",
    assignment_id: "",
    session_id: "",
    created_at: createdAt,
    updated_at: createdAt,
    progress_notes: ["Task created from manifest application."],
    artifacts_changed: [],
    blocked_by: [],
    next_steps: proposalTask.next_steps ?? [],
    handoff_summary: "",
    done_criteria: proposalTask.definition_of_done ?? [],
    worker_requirements: {
      required_skills: proposalTask.worker_requirements?.required_skills ?? [],
      requires_live_validation: proposalTask.worker_requirements?.requires_live_validation ?? false,
      validation_instructions: proposalTask.worker_requirements?.validation_instructions ?? [],
      target_identifiers: proposalTask.worker_requirements?.target_identifiers ?? []
    }
  };
}

function renderManifestMarkdown(proposal) {
  const lines = [];
  lines.push(`# Task Manifest: ${proposal.source_prd_id}`);
  lines.push("");
  lines.push("## Metadata");
  lines.push("");
  lines.push(`- Manifest ID: \`${proposal.manifest_id}\``);
  lines.push(`- Source PRD: \`${proposal.source_prd_id}\``);
  lines.push(`- Generated On: \`${proposal.generated_on}\``);
  lines.push(`- Status: \`${proposal.status ?? "draft"}\``);
  lines.push("");
  lines.push("## Interface Contract");
  lines.push("");
  for (const item of proposal.interface_contract ?? []) {
    lines.push(`- ${item}`);
  }
  lines.push("");
  lines.push("## Tasks");
  lines.push("");

  for (const task of proposal.tasks) {
    lines.push(`### ${task.task_id}: ${task.title}`);
    lines.push("");
    lines.push(`- Source PRD: \`${proposal.source_prd_id}\``);
    lines.push(`- Requirement Refs: ${task.requirement_refs.map((item) => `\`${item}\``).join(", ") || "`none`"}`);
    lines.push(`- Depends On: ${task.dependencies.length ? task.dependencies.map((item) => `\`${item}\``).join(", ") : "`none`"}`);
    lines.push(`- Priority: \`${task.priority}\``);
    lines.push(`- Suggested Owner Type: \`${task.suggested_owner_type}\``);
    if (task.owned_files?.length) {
      lines.push("- Owned Files:");
      for (const ownedFile of task.owned_files) {
        lines.push(`  - \`${ownedFile}\``);
      }
    }
    if (task.interface_ownership) {
      lines.push("- Interface Ownership:");
      lines.push(`  - \`${task.interface_ownership}\``);
    }
    lines.push("- Definition of Done:");
    for (const item of task.definition_of_done ?? []) {
      lines.push(`  - ${item.startsWith("`") ? item : `\`${item}\``}`);
    }
    if (task.deliverables?.length) {
      lines.push("- Deliverables:");
      for (const item of task.deliverables) {
        lines.push(`  - \`${item}\``);
      }
    }
    if (task.worker_requirements) {
      lines.push("- Worker Requirements:");
      lines.push(
        `  - Required Skills: ${
          task.worker_requirements.required_skills?.length
            ? task.worker_requirements.required_skills.map((item) => `\`${item}\``).join(", ")
            : "`none`"
        }`
      );
      lines.push(
        `  - Requires Live Validation: \`${task.worker_requirements.requires_live_validation ? "true" : "false"}\``
      );
      if (task.worker_requirements.validation_instructions?.length) {
        lines.push("  - Validation Instructions:");
        for (const item of task.worker_requirements.validation_instructions) {
          lines.push(`    - \`${item}\``);
        }
      }
      if (task.worker_requirements.target_identifiers?.length) {
        lines.push("  - Target Identifiers:");
        for (const item of task.worker_requirements.target_identifiers) {
          lines.push(`    - \`${item}\``);
        }
      }
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

async function compileSchemas() {
  const ajv = new Ajv2020({ allErrors: true });
  addFormats(ajv);
  const taskSchema = await readJson(path.join(SCHEMA_DIR, "task-status.schema.json"));
  const assignmentSchema = await readJson(path.join(SCHEMA_DIR, "agent-assignment.schema.json"));
  return {
    validateTask: ajv.compile(taskSchema),
    validateAssignment: ajv.compile(assignmentSchema)
  };
}

function validateMonotonicDates(record, startField, endField, label) {
  const start = Date.parse(record[startField]);
  const end = Date.parse(record[endField]);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    throw new Error(`${label} has non-monotonic timestamps`);
  }
}

async function validateProject(projectDir) {
  const { validateTask, validateAssignment } = await compileSchemas();
  const tasks = await loadAllTasks(projectDir);
  const assignments = await loadAllAssignments(projectDir);
  const taskIds = new Set(tasks.map((task) => task.task_id));
  const assignmentMap = new Map(assignments.map((assignment) => [assignment.assignment_id, assignment]));

  for (const task of tasks) {
    if (!validateTask(task)) {
      throw new Error(`Task ${task.task_id} failed schema validation: ${JSON.stringify(validateTask.errors)}`);
    }
    validateMonotonicDates(task, "created_at", "updated_at", `Task ${task.task_id}`);
    if (!TASK_STATUSES.has(task.status)) {
      throw new Error(`Task ${task.task_id} has unsupported status ${task.status}`);
    }
    for (const dependency of task.dependencies) {
      if (!taskIds.has(dependency)) {
        throw new Error(`Task ${task.task_id} depends on missing task ${dependency}`);
      }
    }
    if (task.assignment_id) {
      const assignment = assignmentMap.get(task.assignment_id);
      if (!assignment) {
        throw new Error(`Task ${task.task_id} references missing assignment ${task.assignment_id}`);
      }
      if (assignment.task_id !== task.task_id) {
        throw new Error(`Task ${task.task_id} references assignment ${task.assignment_id} owned by ${assignment.task_id}`);
      }
      if (task.agent_id && assignment.agent_id !== task.agent_id) {
        throw new Error(`Task ${task.task_id} agent ${task.agent_id} does not match assignment ${assignment.assignment_id}`);
      }
    }
  }

  for (const assignment of assignments) {
    if (!validateAssignment(assignment)) {
      throw new Error(
        `Assignment ${assignment.assignment_id} failed schema validation: ${JSON.stringify(validateAssignment.errors)}`
      );
    }
    validateMonotonicDates(assignment, "started_at", "updated_at", `Assignment ${assignment.assignment_id}`);
    if (!ASSIGNMENT_STATUSES.has(assignment.status)) {
      throw new Error(`Assignment ${assignment.assignment_id} has unsupported status ${assignment.status}`);
    }
    if (!taskIds.has(assignment.task_id)) {
      throw new Error(`Assignment ${assignment.assignment_id} references missing task ${assignment.task_id}`);
    }
  }

  return { tasks, assignments };
}

async function refreshProjectState(projectDir) {
  const state = await loadProjectState(projectDir);
  const tasks = await loadAllTasks(projectDir);
  const manifestsDir = path.join(projectDir, "tasks", "manifests");
  const manifestEntries = await readdir(manifestsDir, { withFileTypes: true });
  const counts = {
    todo: 0,
    ready: 0,
    in_progress: 0,
    blocked: 0,
    review: 0,
    done: 0,
    cancelled: 0
  };

  for (const task of tasks) {
    counts[task.status] += 1;
  }

  state.task_summary = counts;
  state.active_manifests = manifestEntries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => {
      const match = entry.name.match(/^(TM-\d+[A-Z]?)/);
      return match ? match[1] : null;
    })
    .filter(Boolean);
  state.accepted_change_prds = [...new Set(tasks.map((task) => task.source_prd_id).filter((id) => /^CPRD-\d+[A-Z]?$/.test(id)))];
  state.updated_at = nowIso();

  await saveProjectState(projectDir, state);
  return state;
}

function readPromptVariables(vars) {
  if (!vars) {
    return {};
  }
  return readJson(path.isAbsolute(vars) ? vars : path.join(ROOT, vars));
}

async function renderPrompt(templateName, varsFile) {
  const templatePath = path.join(PROMPTS_ROOT, `${templateName}.md`);
  const template = await readFile(templatePath, "utf8");
  const variables = await readPromptVariables(varsFile);
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    if (variables[key] === undefined) {
      return `{{${key}}}`;
    }
    return Array.isArray(variables[key]) ? variables[key].join("\n") : String(variables[key]);
  });
}

async function initProject(options) {
  const slug = required(options, "slug");
  const projectId = required(options, "project-id");
  const name = required(options, "name");
  const basePrdId = options["base-prd-id"] ?? "PRD-BASE-001";
  const projectDir = path.join(ROOT, "projects", slug);

  await ensureDir(path.join(projectDir, "prds", "base"));
  await ensureDir(path.join(projectDir, "prds", "changes"));
  await ensureDir(path.join(projectDir, "prds", "merged"));
  await ensureDir(path.join(projectDir, "tasks", "manifests"));
  await ensureDir(path.join(projectDir, "tasks", "task-status"));
  await ensureDir(path.join(projectDir, "agents", "assignments"));
  await ensureDir(path.join(projectDir, "agents", "sessions"));
  await ensureDir(path.join(projectDir, "state"));

  await saveProjectConfig(projectDir, {
    project_id: projectId,
    name,
    slug,
    base_prd_id: basePrdId,
    active_manifest_ids: [],
    app_path: `projects/${slug}/app`
  });

  const stateTemplate = await readJson(path.join(TEMPLATE_DIR, "project-state-template.json"));
  stateTemplate.project_id = projectId;
  stateTemplate.name = name;
  stateTemplate.base_prd_id = basePrdId;
  stateTemplate.updated_at = nowIso();
  await saveProjectState(projectDir, stateTemplate);

  const basePrdTemplate = await readFile(path.join(TEMPLATE_DIR, "base-prd-template.md"), "utf8");
  const prdFile = path.join(projectDir, "prds", "base", `${basePrdId}-${slug}.md`);
  const dated = new Date().toISOString().slice(0, 10);
  await writeFile(
    prdFile,
    basePrdTemplate
      .replace("<Project Or Initiative Name>", name)
      .replace("`PRD-BASE-001`", `\`${basePrdId}\``)
      .replace("<owner>", "orchestrator")
      .replace(/<YYYY-MM-DD>/g, dated),
    "utf8"
  );

  console.log(`Initialized project at ${projectDir}`);
}

async function draftBasePrdPrompt(options) {
  const briefFile = path.isAbsolute(required(options, "brief"))
    ? required(options, "brief")
    : path.join(ROOT, required(options, "brief"));
  const constraintsFile = options.constraints
    ? path.isAbsolute(options.constraints)
      ? options.constraints
      : path.join(ROOT, options.constraints)
    : null;
  const templateBody = await readFile(path.join(TEMPLATE_DIR, "base-prd-template.md"), "utf8");
  const rendered = await renderPrompt("base-prd/v1", null);
  const prompt = rendered
    .replace("{{project_name}}", required(options, "project-name"))
    .replace("{{project_brief}}", await readFile(briefFile, "utf8"))
    .replace("{{constraints}}", constraintsFile ? await readFile(constraintsFile, "utf8") : "None provided.")
    .replace("{{template_body}}", templateBody);
  process.stdout.write(prompt);
}

async function draftChangePrdPrompt(options) {
  const changeFile = path.isAbsolute(required(options, "change"))
    ? required(options, "change")
    : path.join(ROOT, required(options, "change"));
  const baselineSummaryFile = options["baseline-summary"]
    ? path.isAbsolute(options["baseline-summary"])
      ? options["baseline-summary"]
      : path.join(ROOT, options["baseline-summary"])
    : null;
  const impactedItemsFile = options["impacted-items"]
    ? path.isAbsolute(options["impacted-items"])
      ? options["impacted-items"]
      : path.join(ROOT, options["impacted-items"])
    : null;
  const templateBody = await readFile(path.join(TEMPLATE_DIR, "change-prd-template.md"), "utf8");
  const rendered = await renderPrompt("change-prd/v1", null);
  const prompt = rendered
    .replace("{{base_prd_id}}", required(options, "base-prd-id"))
    .replace("{{baseline_summary}}", baselineSummaryFile ? await readFile(baselineSummaryFile, "utf8") : "None provided.")
    .replace("{{change_request}}", await readFile(changeFile, "utf8"))
    .replace("{{impacted_items}}", impactedItemsFile ? await readFile(impactedItemsFile, "utf8") : "None provided.")
    .replace("{{template_body}}", templateBody);
  process.stdout.write(prompt);
}

async function proposeManifestPrompt(options) {
  const projectDir = projectPath(required(options, "project"));
  const prdFile = path.isAbsolute(required(options, "prd")) ? required(options, "prd") : path.join(ROOT, required(options, "prd"));
  const config = await loadProjectConfig(projectDir);
  const manifestSummaryFile = options["existing-summary"]
    ? path.isAbsolute(options["existing-summary"])
      ? options["existing-summary"]
      : path.join(ROOT, options["existing-summary"])
    : null;
  const rendered = await renderPrompt("manifest-from-prd/v1", null);
  const prompt = rendered
    .replace("{{project_slug}}", config.slug)
    .replace("{{app_path}}", config.app_path ?? "")
    .replace(
      "{{existing_manifest_summary}}",
      manifestSummaryFile ? await readFile(manifestSummaryFile, "utf8") : "None provided."
    )
    .replace("{{prd_content}}", await readFile(prdFile, "utf8"));
  process.stdout.write(prompt);
}

async function applyManifest(options) {
  const projectDir = projectPath(required(options, "project"));
  const proposalFile = path.isAbsolute(required(options, "proposal"))
    ? required(options, "proposal")
    : path.join(ROOT, required(options, "proposal"));
  const proposal = await readJson(proposalFile);
  const createdAt = nowIso();
  const manifestName = options.file ?? `${proposal.manifest_id.toLowerCase()}-${proposal.source_prd_id.toLowerCase()}.md`;
  const manifestPath = path.join(projectDir, "tasks", "manifests", manifestName);
  await writeFile(manifestPath, renderManifestMarkdown(proposal), "utf8");

  for (const proposalTask of proposal.tasks) {
    const task = normalizeTaskProposal(proposalTask, proposal.source_prd_id, createdAt);
    await saveTask(projectDir, task);
  }

  await refreshProjectState(projectDir);
  console.log(`Applied manifest ${proposal.manifest_id} to ${projectDir}`);
}

async function createAssignment(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  const assignment = {
    assignment_id: required(options, "assignment-id"),
    task_id: task.task_id,
    agent_id: required(options, "agent-id"),
    agent_role: required(options, "agent-role"),
    status: options.status ?? "assigned",
    started_at: nowIso(),
    updated_at: nowIso(),
    session_id: required(options, "session-id"),
    source_prd_id: task.source_prd_id,
    requires_handoff: false,
    handoff_to: "",
    handoff_summary: "",
    constraints: listify(options.constraint).length
      ? listify(options.constraint)
      : [
          "Keep task scope limited to the referenced requirement IDs.",
          "Update task status before ending the session.",
          "Consume external interfaces instead of redefining them unless ownership allows changes."
        ],
    artifacts_expected: listify(options.artifact)
  };

  task.assignment_id = assignment.assignment_id;
  task.agent_id = assignment.agent_id;
  task.session_id = assignment.session_id;
  task.status = task.status === "ready" ? "ready" : task.dependencies.length ? "todo" : "ready";
  task.updated_at = assignment.updated_at;
  task.progress_notes.push(`Assigned to ${assignment.agent_id} through ${assignment.assignment_id}.`);

  await saveAssignment(projectDir, assignment);
  await saveTask(projectDir, task);
  await refreshProjectState(projectDir);
  console.log(`Created assignment ${assignment.assignment_id} for ${task.task_id}`);
}

async function startTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  for (const dependencyId of task.dependencies) {
    const dependency = await loadTask(projectDir, dependencyId);
    if (dependency.status !== "done") {
      throw new Error(`Cannot start ${task.task_id}; dependency ${dependencyId} is ${dependency.status}`);
    }
  }
  if (!task.assignment_id) {
    throw new Error(`Cannot start ${task.task_id}; no assignment is attached`);
  }
  const assignment = await loadAssignment(projectDir, task.assignment_id);
  task.status = "in_progress";
  task.updated_at = nowIso();
  task.progress_notes.push(`Work started in session ${task.session_id || assignment.session_id}.`);
  assignment.status = "active";
  assignment.updated_at = task.updated_at;
  await saveTask(projectDir, task);
  await saveAssignment(projectDir, assignment);
  await refreshProjectState(projectDir);
  console.log(`Started ${task.task_id}`);
}

async function readyTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  for (const dependencyId of task.dependencies) {
    const dependency = await loadTask(projectDir, dependencyId);
    if (dependency.status !== "done") {
      throw new Error(`Cannot mark ${task.task_id} ready; dependency ${dependencyId} is ${dependency.status}`);
    }
  }
  task.status = "ready";
  task.updated_at = nowIso();
  task.progress_notes.push("Task is ready after dependencies completed.");
  await saveTask(projectDir, task);
  await refreshProjectState(projectDir);
  console.log(`Marked ${task.task_id} ready`);
}

async function updateTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  task.updated_at = nowIso();
  const notes = listify(options.note, { splitCommas: false });
  const artifacts = listify(options.artifact);
  const nextSteps = listify(options["next-step"], { splitCommas: false });
  task.progress_notes.push(...notes);
  task.artifacts_changed = [...new Set([...task.artifacts_changed, ...artifacts])];
  task.next_steps = [...new Set([...task.next_steps, ...nextSteps])];
  await saveTask(projectDir, task);
  await refreshProjectState(projectDir);
  console.log(`Updated ${task.task_id}`);
}

async function blockTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  if (!task.assignment_id) {
    throw new Error(`Cannot block ${task.task_id}; no assignment is attached`);
  }
  const assignment = await loadAssignment(projectDir, task.assignment_id);
  task.status = "blocked";
  task.updated_at = nowIso();
  task.blocked_by = [...new Set([...task.blocked_by, ...listify(required(options, "reason"), { splitCommas: false })])];
  if (options.summary) {
    task.handoff_summary = options.summary;
  }
  task.progress_notes.push(`Task blocked: ${task.blocked_by.join("; ")}`);
  assignment.status = "handoff_needed";
  assignment.requires_handoff = true;
  assignment.updated_at = task.updated_at;
  assignment.handoff_summary = options.summary ?? assignment.handoff_summary;
  await saveTask(projectDir, task);
  await saveAssignment(projectDir, assignment);
  await refreshProjectState(projectDir);
  console.log(`Blocked ${task.task_id}`);
}

async function handoffTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  const newAssignmentId = required(options, "assignment-id");
  const summary = options.summary ?? "";

  if (task.assignment_id) {
    const previousAssignment = await loadAssignment(projectDir, task.assignment_id);
    previousAssignment.status = "handoff_needed";
    previousAssignment.requires_handoff = true;
    previousAssignment.handoff_to = required(options, "agent-id");
    previousAssignment.handoff_summary = summary || previousAssignment.handoff_summary;
    previousAssignment.updated_at = nowIso();
    await saveAssignment(projectDir, previousAssignment);
  }

  const assignment = {
    assignment_id: newAssignmentId,
    task_id: task.task_id,
    agent_id: required(options, "agent-id"),
    agent_role: required(options, "agent-role"),
    status: "assigned",
    started_at: nowIso(),
    updated_at: nowIso(),
    session_id: required(options, "session-id"),
    source_prd_id: task.source_prd_id,
    requires_handoff: false,
    handoff_to: "",
    handoff_summary: summary,
    constraints: listify(options.constraint).length
      ? listify(options.constraint)
      : ["Resume from the current task status file and preserve prior session history."],
    artifacts_expected: listify(options.artifact)
  };

  task.assignment_id = assignment.assignment_id;
  task.agent_id = assignment.agent_id;
  task.session_id = assignment.session_id;
  task.updated_at = assignment.updated_at;
  task.progress_notes.push(`Task handed off to ${assignment.agent_id} through ${assignment.assignment_id}.`);
  if (summary) {
    task.handoff_summary = summary;
  }
  await saveAssignment(projectDir, assignment);
  await saveTask(projectDir, task);
  await refreshProjectState(projectDir);
  console.log(`Handed off ${task.task_id} to ${assignment.assignment_id}`);
}

async function completeTask(options) {
  const projectDir = projectPath(required(options, "project"));
  const task = await loadTask(projectDir, required(options, "task"));
  const status = options.status ?? "done";
  if (!new Set(["done", "review"]).has(status)) {
    throw new Error("Complete only supports status done or review");
  }
  task.status = status;
  task.updated_at = nowIso();
  task.handoff_summary = required(options, "summary");
  task.progress_notes.push(`Task moved to ${status}.`);
  if (task.assignment_id) {
    const assignment = await loadAssignment(projectDir, task.assignment_id);
    assignment.status = "completed";
    assignment.updated_at = task.updated_at;
    assignment.handoff_summary = task.handoff_summary;
    await saveAssignment(projectDir, assignment);
  }
  await saveTask(projectDir, task);
  await refreshProjectState(projectDir);
  console.log(`Completed ${task.task_id} with status ${status}`);
}

async function reportProject(options) {
  const projectDir = projectPath(required(options, "project"));
  const config = await loadProjectConfig(projectDir);
  const state = await loadProjectState(projectDir);
  const tasks = await loadAllTasks(projectDir);
  const blocked = tasks.filter((task) => task.status === "blocked").map((task) => task.task_id);
  const active = tasks.filter((task) => task.status === "in_progress").map((task) => task.task_id);
  const ready = tasks.filter((task) => task.status === "ready").map((task) => task.task_id);

  console.log(`# ${config.name}`);
  console.log(`Project: ${config.project_id}`);
  console.log(`Active manifests: ${(state.active_manifests ?? []).join(", ") || "none"}`);
  console.log(`Task summary: ${JSON.stringify(state.task_summary)}`);
  console.log(`Ready tasks: ${ready.join(", ") || "none"}`);
  console.log(`Active tasks: ${active.join(", ") || "none"}`);
  console.log(`Blocked tasks: ${blocked.join(", ") || "none"}`);
}

async function validateCommand(options) {
  if (options.all) {
    const projectDirs = await findProjectDirs();
    for (const projectDir of projectDirs) {
      await validateProject(projectDir);
      console.log(`Validated ${projectDir}`);
    }
    return;
  }

  const projectDir = projectPath(required(options, "project"));
  await validateProject(projectDir);
  console.log(`Validated ${projectDir}`);
}

export async function main(argv) {
  const { positionals, options } = parseArgs(argv);
  const [group, action] = positionals;

  if (!group) {
    console.log(usage().trim());
    return;
  }

  if (group === "init") {
    await initProject(options);
    return;
  }

  if (group === "prd" && action === "draft-base") {
    await draftBasePrdPrompt(options);
    return;
  }

  if (group === "prd" && action === "draft-change") {
    await draftChangePrdPrompt(options);
    return;
  }

  if (group === "manifest" && action === "propose") {
    await proposeManifestPrompt(options);
    return;
  }

  if (group === "manifest" && action === "apply") {
    await applyManifest(options);
    return;
  }

  if (group === "assign" && action === "create") {
    await createAssignment(options);
    return;
  }

  if (group === "task" && action === "start") {
    await startTask(options);
    return;
  }

  if (group === "task" && action === "ready") {
    await readyTask(options);
    return;
  }

  if (group === "task" && action === "update") {
    await updateTask(options);
    return;
  }

  if (group === "task" && action === "block") {
    await blockTask(options);
    return;
  }

  if (group === "task" && action === "handoff") {
    await handoffTask(options);
    return;
  }

  if (group === "task" && action === "complete") {
    await completeTask(options);
    return;
  }

  if (group === "validate") {
    await validateCommand(options);
    return;
  }

  if (group === "state" && action === "refresh") {
    const projectDir = projectPath(required(options, "project"));
    await refreshProjectState(projectDir);
    console.log(`Refreshed ${projectDir}`);
    return;
  }

  if (group === "report") {
    await reportProject(options);
    return;
  }

  if (group === "prompt" && action === "render") {
    const output = await renderPrompt(required(options, "template"), options.vars);
    process.stdout.write(output);
    return;
  }

  if (group === "orchestrate" && action === "bootstrap") {
    await orchestrateBootstrap(options);
    return;
  }

  if (group === "orchestrate" && action === "approve-prd") {
    await orchestrateApprovePrd(options);
    return;
  }

  if (group === "orchestrate" && action === "approve-manifest") {
    await orchestrateApproveManifest(options);
    return;
  }

  if (group === "orchestrate" && action === "run") {
    await orchestrateRun(options);
    return;
  }

  if (group === "orchestrate" && action === "approve-task") {
    await orchestrateApproveTask(options);
    return;
  }

  if (group === "orchestrate" && action === "status") {
    await orchestrateStatus(options);
    return;
  }

  if (group === "orchestrate" && action === "next") {
    await orchestrateNext(options);
    return;
  }

  if (group === "orchestrate" && action === "packets") {
    await orchestratePackets(options);
    return;
  }

  if (group === "orchestrate" && action === "packet") {
    await orchestratePacket(options);
    return;
  }

  if (group === "orchestrate" && action === "results") {
    await orchestrateResults(options);
    return;
  }

  if (group === "orchestrate" && action === "approvals") {
    await orchestrateApprovals(options);
    return;
  }

  console.log(usage().trim());
  process.exitCode = 1;
}
