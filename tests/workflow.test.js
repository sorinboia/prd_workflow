import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import os from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);
const repoRoot = process.cwd();

async function run(args, cwd) {
  return execFileAsync("node", [path.join(repoRoot, "src/cli.js"), ...args], {
    cwd,
    env: process.env
  });
}

test("init creates the workflow folder structure", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-init-"));
  await run(["init", "--slug", "alpha-lab", "--name", "Alpha Lab", "--project-id", "PROJECT-900"], tempDir);

  const projectYaml = await readFile(path.join(tempDir, "projects", "alpha-lab", "project.yaml"), "utf8");
  const projectState = JSON.parse(
    await readFile(path.join(tempDir, "projects", "alpha-lab", "state", "project-state.json"), "utf8")
  );

  assert.match(projectYaml, /project_id: PROJECT-900/);
  assert.equal(projectState.name, "Alpha Lab");
});

test("manifest apply creates task state files from a proposal", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-manifest-"));
  await run(["init", "--slug", "beta-lab", "--name", "Beta Lab", "--project-id", "PROJECT-901"], tempDir);

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-101",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: ["form id: `#item-form`"],
        tasks: [
          {
            task_id: "TASK-101",
            title: "Build shell",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "frontend",
            owned_files: ["projects/beta-lab/app/index.html"],
            interface_ownership: "Owns the DOM structure.",
            definition_of_done: ["HTML shell exists"],
            deliverables: ["projects/beta-lab/app/index.html"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "manifest",
      "apply",
      "--project",
      "projects/beta-lab",
      "--proposal",
      proposalPath,
      "--file",
      "TM-101-base.md"
    ],
    tempDir
  );

  const task = JSON.parse(
    await readFile(path.join(tempDir, "projects", "beta-lab", "tasks", "task-status", "TASK-101.json"), "utf8")
  );
  assert.equal(task.title, "Build shell");
  assert.equal(task.status, "ready");
});

test("prompt render substitutes variables into a prompt template", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-prompt-"));
  const varsPath = path.join(tempDir, "vars.json");
  await writeFile(
    varsPath,
    JSON.stringify(
      {
        project_slug: "gamma",
        app_path: "projects/gamma/app",
        existing_manifest_summary: "none",
        prd_content: "PRD body"
      },
      null,
      2
    ),
    "utf8"
  );

  const { stdout } = await run(
    ["prompt", "render", "--template", "manifest-from-prd/v1", "--vars", varsPath],
    repoRoot
  );

  assert.match(stdout, /Project slug:\ngamma/);
  assert.match(stdout, /PRD content:\nPRD body/);
});

test("prompt render supports the Codex worker prompt", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-codex-prompt-"));
  const varsPath = path.join(tempDir, "vars.json");
  await writeFile(
    varsPath,
    JSON.stringify(
      {
        packet_path: "/tmp/packet.json",
        worker_result_template: '{"outcome":"completed"}'
      },
      null,
      2
    ),
    "utf8"
  );

  const { stdout } = await run(["prompt", "render", "--template", "codex-worker/v1", "--vars", varsPath], repoRoot);
  assert.match(stdout, /Packet path:\n\/tmp\/packet.json/);
  assert.match(stdout, /Required output shape:/);
  assert.match(stdout, /Load and use any skills named in the packet before acting\./);
  assert.match(stdout, /validation_evidence/);
});

test("orchestrate bootstrap creates a pending PRD approval state", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-orch-bootstrap-"));
  const briefPath = path.join(tempDir, "brief.md");
  await writeFile(briefPath, "Build a lightweight planning tool.", "utf8");

  await run(
    [
      "orchestrate",
      "bootstrap",
      "--slug",
      "delta-lab",
      "--name",
      "Delta Lab",
      "--project-id",
      "PROJECT-902",
      "--brief",
      briefPath
    ],
    tempDir
  );

  const state = JSON.parse(
    await readFile(path.join(tempDir, "projects", "delta-lab", "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(state.status, "awaiting_prd_approval");
  assert.equal(state.pending_approval.type, "base_prd");
});

test("orchestrator approves planning artifacts, dispatches work, and applies worker results", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-orch-run-"));
  const briefPath = path.join(tempDir, "brief.md");
  await writeFile(briefPath, "Build a simple workflow tracker.", "utf8");

  await run(
    [
      "orchestrate",
      "bootstrap",
      "--slug",
      "epsilon-lab",
      "--name",
      "Epsilon Lab",
      "--project-id",
      "PROJECT-903",
      "--brief",
      briefPath
    ],
    tempDir
  );

  const projectDir = path.join(tempDir, "projects", "epsilon-lab");
  const prdPath = path.join(projectDir, "prds", "base", "PRD-BASE-001-epsilon-lab.md");
  await run(["orchestrate", "approve-prd", "--project", "projects/epsilon-lab", "--prd", prdPath], tempDir);

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-201",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: ["api route: `GET /items`"],
        tasks: [
          {
            task_id: "TASK-201",
            title: "Implement API",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "backend",
            owned_files: ["projects/epsilon-lab/app/server.js"],
            interface_ownership: "Owns the API contract.",
            definition_of_done: ["API responds successfully"],
            deliverables: ["projects/epsilon-lab/app/server.js"],
            worker_requirements: {
              required_skills: ["skill-a"],
              requires_live_validation: false,
              validation_instructions: ["Run unit verification"],
              target_identifiers: ["local:api"]
            }
          },
          {
            task_id: "TASK-202",
            title: "Review integrated behavior",
            requirement_refs: ["FR-002"],
            dependencies: ["TASK-201"],
            priority: 2,
            suggested_owner_type: "reviewer",
            owned_files: ["projects/epsilon-lab/app/README.md"],
            interface_ownership: "Consumes the integrated behavior.",
            definition_of_done: ["Review notes exist"],
            deliverables: ["projects/epsilon-lab/app/README.md"],
            worker_requirements: {
              required_skills: [],
              requires_live_validation: false,
              validation_instructions: [],
              target_identifiers: []
            }
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "orchestrate",
      "approve-manifest",
      "--project",
      "projects/epsilon-lab",
      "--proposal",
      proposalPath,
      "--manifest-file",
      "TM-201-base.md"
    ],
    tempDir
  );

  await run(["orchestrate", "run", "--project", "projects/epsilon-lab"], tempDir);

  const stateAfterDispatch = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(stateAfterDispatch.status, "executing");
  assert.equal(stateAfterDispatch.active_workers.length, 1);

  const firstResultPath = stateAfterDispatch.active_workers[0].result_file;
  await writeFile(
    firstResultPath,
    JSON.stringify(
      {
        outcome: "completed",
        summary: "API implementation completed.",
        progress_notes: ["Implemented the initial API route."],
        artifacts_changed: ["projects/epsilon-lab/app/server.js"],
        next_steps: ["Run review task."],
        blocked_by: [],
        handoff_recommendation: "",
        confidence: "high",
        validation_evidence: [
          {
            kind: "command",
            target: "local",
            status: "passed",
            check: "verify api",
            evidence: "route implemented",
            artifact_paths: ["projects/epsilon-lab/app/server.js"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(["orchestrate", "run", "--project", "projects/epsilon-lab"], tempDir);

  const task201 = JSON.parse(
    await readFile(path.join(projectDir, "tasks", "task-status", "TASK-201.json"), "utf8")
  );
  const stateAfterResult = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(task201.status, "done");
  assert.equal(stateAfterResult.active_workers.length, 1);

  const secondResultPath = stateAfterResult.active_workers[0].result_file;
  await writeFile(
    secondResultPath,
    JSON.stringify(
      {
        outcome: "completed",
        summary: "Review completed and ready for approval.",
        progress_notes: ["Completed review notes."],
        artifacts_changed: ["projects/epsilon-lab/app/README.md"],
        next_steps: [],
        blocked_by: [],
        handoff_recommendation: "",
        confidence: "high",
        validation_evidence: [
          {
            kind: "review",
            target: "local",
            status: "passed",
            check: "review notes",
            evidence: "review completed",
            artifact_paths: ["projects/epsilon-lab/app/README.md"]
          }
        ],
        final_status: "review"
      },
      null,
      2
    ),
    "utf8"
  );

  await run(["orchestrate", "run", "--project", "projects/epsilon-lab"], tempDir);

  const task202 = JSON.parse(
    await readFile(path.join(projectDir, "tasks", "task-status", "TASK-202.json"), "utf8")
  );
  assert.equal(task202.status, "review");

  await run(["orchestrate", "approve-task", "--project", "projects/epsilon-lab", "--task", "TASK-202"], tempDir);

  const finalState = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(finalState.status, "completed");
});

test("orchestrate next, packets, and invalid results support the Codex operator loop", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-codex-loop-"));
  const briefPath = path.join(tempDir, "brief.md");
  await writeFile(briefPath, "Build a Codex-centered operator loop.", "utf8");

  await run(
    [
      "orchestrate",
      "bootstrap",
      "--slug",
      "zeta-lab",
      "--name",
      "Zeta Lab",
      "--project-id",
      "PROJECT-904",
      "--brief",
      briefPath
    ],
    tempDir
  );

  const projectDir = path.join(tempDir, "projects", "zeta-lab");

  let next = JSON.parse((await run(["orchestrate", "next", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(next.action, "approve_prd");

  const prdPath = path.join(projectDir, "prds", "base", "PRD-BASE-001-zeta-lab.md");
  await run(["orchestrate", "approve-prd", "--project", "projects/zeta-lab", "--prd", prdPath], tempDir);

  next = JSON.parse((await run(["orchestrate", "next", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(next.action, "approve_manifest");

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-301",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: ["dom id: `#root`"],
        tasks: [
          {
            task_id: "TASK-301",
            title: "Create root page",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "frontend",
            owned_files: ["projects/zeta-lab/app/index.html"],
            interface_ownership: "Owns the root DOM.",
            definition_of_done: ["Root page exists"],
            deliverables: ["projects/zeta-lab/app/index.html"],
            worker_requirements: {
              required_skills: ["f5-bigip-irules"],
              requires_live_validation: true,
              validation_instructions: ["Run live traffic test"],
              target_identifiers: ["/Common/TestVs"]
            }
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "orchestrate",
      "approve-manifest",
      "--project",
      "projects/zeta-lab",
      "--proposal",
      proposalPath,
      "--manifest-file",
      "TM-301-base.md"
    ],
    tempDir
  );

  next = JSON.parse((await run(["orchestrate", "next", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(next.action, "run_orchestrator");

  await run(["orchestrate", "run", "--project", "projects/zeta-lab"], tempDir);

  const packets = JSON.parse((await run(["orchestrate", "packets", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(packets.length, 1);
  assert.equal(packets[0].status, "awaiting_result");

  const packet = JSON.parse(
    (await run(["orchestrate", "packet", "--project", "projects/zeta-lab", "--task", "TASK-301"], tempDir)).stdout
  );
  assert.equal(packet.task_id, "TASK-301");
  assert.deepEqual(packet.required_skills, ["f5-bigip-irules"]);
  assert.equal(packet.requires_live_validation, true);
  assert.deepEqual(packet.validation_instructions, ["Run live traffic test"]);
  assert.deepEqual(packet.target_identifiers, ["/Common/TestVs"]);

  next = JSON.parse((await run(["orchestrate", "next", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(next.action, "run_workers");

  await writeFile(
    packet.result_file,
    JSON.stringify(
      {
        outcome: "completed",
        summary: "Missing arrays should fail schema validation"
      },
      null,
      2
    ),
    "utf8"
  );

  await run(["orchestrate", "run", "--project", "projects/zeta-lab"], tempDir);

  const stateAfterInvalid = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(stateAfterInvalid.status, "worker_result_invalid");

  const approvals = JSON.parse((await run(["orchestrate", "approvals", "--project", "projects/zeta-lab"], tempDir)).stdout);
  assert.equal(Array.isArray(approvals), true);
});

test("worker result validation rejects malformed validation evidence", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-worker-evidence-"));
  const briefPath = path.join(tempDir, "brief.md");
  await writeFile(briefPath, "Build a worker evidence flow.", "utf8");

  await run(
    [
      "orchestrate",
      "bootstrap",
      "--slug",
      "kappa-lab",
      "--name",
      "Kappa Lab",
      "--project-id",
      "PROJECT-908",
      "--brief",
      briefPath
    ],
    tempDir
  );

  const projectDir = path.join(tempDir, "projects", "kappa-lab");
  const prdPath = path.join(projectDir, "prds", "base", "PRD-BASE-001-kappa-lab.md");
  await run(["orchestrate", "approve-prd", "--project", "projects/kappa-lab", "--prd", prdPath], tempDir);

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-901",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-19",
        status: "draft",
        interface_contract: [],
        tasks: [
          {
            task_id: "TASK-901",
            title: "Create evidence task",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "worker",
            owned_files: ["projects/kappa-lab/app/index.html"],
            interface_ownership: "Owns one file.",
            definition_of_done: ["One file exists"],
            deliverables: ["projects/kappa-lab/app/index.html"],
            worker_requirements: {
              required_skills: [],
              requires_live_validation: false,
              validation_instructions: [],
              target_identifiers: []
            }
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "orchestrate",
      "approve-manifest",
      "--project",
      "projects/kappa-lab",
      "--proposal",
      proposalPath,
      "--manifest-file",
      "TM-901-base.md"
    ],
    tempDir
  );

  await run(["orchestrate", "run", "--project", "projects/kappa-lab"], tempDir);

  const packet = JSON.parse(
    (await run(["orchestrate", "packet", "--project", "projects/kappa-lab", "--task", "TASK-901"], tempDir)).stdout
  );

  await writeFile(
    packet.expected_result_path,
    JSON.stringify(
      {
        outcome: "completed",
        summary: "This should fail evidence validation.",
        progress_notes: [],
        artifacts_changed: [],
        next_steps: [],
        blocked_by: [],
        handoff_recommendation: "",
        confidence: "high",
        validation_evidence: [
          {
            kind: "command",
            target: "local",
            status: "passed",
            evidence: "missing check field",
            artifact_paths: []
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(["orchestrate", "run", "--project", "projects/kappa-lab"], tempDir);

  const stateAfterInvalid = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );
  assert.equal(stateAfterInvalid.status, "worker_result_invalid");
});

test("task update preserves commas inside one note entry", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-note-"));
  await run(["init", "--slug", "eta-lab", "--name", "Eta Lab", "--project-id", "PROJECT-905"], tempDir);

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-401",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: [],
        tasks: [
          {
            task_id: "TASK-401",
            title: "Write one note",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "reviewer",
            owned_files: ["projects/eta-lab/app/README.md"],
            interface_ownership: "Consumes the final behavior.",
            definition_of_done: ["One note exists"],
            deliverables: ["projects/eta-lab/app/README.md"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "manifest",
      "apply",
      "--project",
      "projects/eta-lab",
      "--proposal",
      proposalPath,
      "--file",
      "TM-401-base.md"
    ],
    tempDir
  );

  await run(
    ["task", "update", "--project", "projects/eta-lab", "--task", "TASK-401", "--note", "Added title, category, and status fields."],
    tempDir
  );

  const task = JSON.parse(
    await readFile(path.join(tempDir, "projects", "eta-lab", "tasks", "task-status", "TASK-401.json"), "utf8")
  );

  assert.equal(task.progress_notes.includes("Added title, category, and status fields."), true);
  assert.equal(task.progress_notes.includes("category"), false);
});

test("state refresh rolls accepted change PRDs into project state", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-change-rollup-"));
  await run(["init", "--slug", "theta-lab", "--name", "Theta Lab", "--project-id", "PROJECT-906"], tempDir);

  const baseProposalPath = path.join(tempDir, "base-proposal.json");
  await writeFile(
    baseProposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-501",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: [],
        tasks: [
          {
            task_id: "TASK-501",
            title: "Baseline task",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "backend",
            owned_files: ["projects/theta-lab/app/server.js"],
            interface_ownership: "Owns the baseline API.",
            definition_of_done: ["Baseline task exists"],
            deliverables: ["projects/theta-lab/app/server.js"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  const changeProposalPath = path.join(tempDir, "change-proposal.json");
  await writeFile(
    changeProposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-502",
        source_prd_id: "CPRD-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: [],
        tasks: [
          {
            task_id: "TASK-502",
            title: "Change task",
            requirement_refs: ["CFR-001"],
            dependencies: ["TASK-501"],
            priority: 2,
            suggested_owner_type: "frontend",
            owned_files: ["projects/theta-lab/app/index.html"],
            interface_ownership: "Extends the baseline UI.",
            definition_of_done: ["Change task exists"],
            deliverables: ["projects/theta-lab/app/index.html"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "manifest",
      "apply",
      "--project",
      "projects/theta-lab",
      "--proposal",
      baseProposalPath,
      "--file",
      "TM-501-base.md"
    ],
    tempDir
  );

  await run(
    [
      "manifest",
      "apply",
      "--project",
      "projects/theta-lab",
      "--proposal",
      changeProposalPath,
      "--file",
      "TM-502-change.md"
    ],
    tempDir
  );

  const state = JSON.parse(
    await readFile(path.join(tempDir, "projects", "theta-lab", "state", "project-state.json"), "utf8")
  );

  assert.deepEqual(state.accepted_change_prds, ["CPRD-001"]);
});

test("orchestrator status becomes completed when all tasks are done", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "prd-workflow-complete-"));
  const briefPath = path.join(tempDir, "brief.md");
  await writeFile(briefPath, "Build a tiny completed workflow.", "utf8");

  await run(
    [
      "orchestrate",
      "bootstrap",
      "--slug",
      "iota-lab",
      "--name",
      "Iota Lab",
      "--project-id",
      "PROJECT-907",
      "--brief",
      briefPath
    ],
    tempDir
  );

  const projectDir = path.join(tempDir, "projects", "iota-lab");
  const prdPath = path.join(projectDir, "prds", "base", "PRD-BASE-001-iota-lab.md");
  await run(["orchestrate", "approve-prd", "--project", "projects/iota-lab", "--prd", prdPath], tempDir);

  const proposalPath = path.join(tempDir, "proposal.json");
  await writeFile(
    proposalPath,
    JSON.stringify(
      {
        manifest_id: "TM-601",
        source_prd_id: "PRD-BASE-001",
        generated_on: "2026-03-18",
        status: "draft",
        interface_contract: [],
        tasks: [
          {
            task_id: "TASK-601",
            title: "Complete one task",
            requirement_refs: ["FR-001"],
            dependencies: [],
            priority: 1,
            suggested_owner_type: "worker",
            owned_files: ["projects/iota-lab/app/README.md"],
            interface_ownership: "Consumes the final behavior.",
            definition_of_done: ["Task completes"],
            deliverables: ["projects/iota-lab/app/README.md"]
          }
        ]
      },
      null,
      2
    ),
    "utf8"
  );

  await run(
    [
      "orchestrate",
      "approve-manifest",
      "--project",
      "projects/iota-lab",
      "--proposal",
      proposalPath,
      "--manifest-file",
      "TM-601-base.md"
    ],
    tempDir
  );

  await run(["orchestrate", "run", "--project", "projects/iota-lab"], tempDir);

  const stateAfterDispatch = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );

  await writeFile(
    stateAfterDispatch.active_workers[0].result_file,
    JSON.stringify(
      {
        outcome: "completed",
        summary: "Task completed cleanly.",
        progress_notes: ["Completed the single task."],
        artifacts_changed: ["projects/iota-lab/app/README.md"],
        next_steps: [],
        blocked_by: [],
        handoff_recommendation: "",
        confidence: "high",
        validation_evidence: [
          {
            kind: "command",
            target: "local",
            status: "passed",
            check: "verify completion",
            evidence: "task completed",
            artifact_paths: ["projects/iota-lab/app/README.md"]
          }
        ],
        final_status: "done"
      },
      null,
      2
    ),
    "utf8"
  );

  await run(["orchestrate", "run", "--project", "projects/iota-lab"], tempDir);

  const finalState = JSON.parse(
    await readFile(path.join(projectDir, "agents", "sessions", "orchestrator-state.json"), "utf8")
  );

  assert.equal(finalState.status, "completed");
  assert.equal(finalState.current_phase, "completed");
});
