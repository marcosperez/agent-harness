/**
 * Selftest del arnés: verifica los mecanismos centrales sin LLM.
 * Corre con: npm run selftest
 */
import { mkdirSync, rmSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { registry } from "./tools/index.js";
import { readFileTool } from "./tools/read-file.js";
import { writeFileTool } from "./tools/write-file.js";
import { bashTool } from "./tools/bash.js";
import { switchProjectTool, newProjectTool, taskUpdateTool, taskListTool } from "./tools/projects.js";
import { loadProjects } from "./projects.js";
import { approveOrAsk } from "./gateway.js";
import { createProvider } from "./providers/index.js";
import { config } from "./config.js";

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

async function main(): Promise<void> {
  const base = join(tmpdir(), `harness-selftest-${Date.now()}`);
  mkdirSync(base, { recursive: true });
  process.chdir(base);

  // Registro de proyectos aislado del arnés real (HARNESS_HOME).
  const harnessHome = join(base, "harness-home");
  mkdirSync(harnessHome, { recursive: true });
  process.env.HARNESS_HOME = harnessHome;

  // --- registro de tools ---
  check("registry tiene 8 tools", registry.forAllowlist(["bash","read_file","write_file","delegate_tool","switch_project","new_project","task_update","task_list"]).length === 8);

  // --- write_file: guarda y exige read antes de sobrescribir ---
  const dir = join(base, "demo-proj");
  mkdirSync(dir, { recursive: true });
  const ctx = { workingDir: dir, projectId: "demo" };

  const w1 = await writeFileTool.run({ path: "a.txt", content: "hola" }, ctx);
  check("write_file crea archivo", w1.ok && readFileSync(join(dir, "a.txt"), "utf8") === "hola");

  const w2 = await writeFileTool.run({ path: "a.txt", content: "chau" }, ctx);
  check("write_file reescribe sin releer tras escribir (misma sesión)", w2.ok);

  // fuera del proyecto: rechaza
  const w3 = await writeFileTool.run({ path: "../fuera.txt", content: "x" }, ctx);
  check("write_file rechaza path fuera del proyecto", !w3.ok);

  // --- read_file ---
  const r1 = await readFileTool.run({ path: "a.txt" }, ctx);
  check("read_file lee con números de línea", r1.ok && r1.output.includes("1|chau"));

  // --- bash: whitelist y GATE ---
  (config as { autoApprove: boolean }).autoApprove = true; // para el selftest no preguntar por stdin

  const b1 = await bashTool.run({ command: "echo hola-arnes" }, ctx);
  check("bash ejecuta echo", b1.ok && b1.output.includes("hola-arnes"));

  const b2 = await bashTool.run({ command: "telnet ejemplo 8080" }, ctx);
  check("bash rechaza binario fuera de whitelist", !b2.ok && b2.output.includes("GATE"));

  const b3 = await bashTool.run({ command: "rm -rf /" }, ctx);
  check("gateway bloquea rm -rf /", !b3.ok);

  // --- proyectos ---
  const registryProjects = join(base, "projects.json");
  process.chdir(base);
  const reg1 = loadProjects();
  check("projects.json inicia vacío", Array.isArray(reg1.projects) && reg1.projects.length === 0);

  // new_project crea estructura (con path explícito dentro del sandbox)
  const np = await newProjectTool.run(
    {
      id: "demo-proj",
      name: "Demo",
      description: "proyecto de prueba",
      path: join(harnessHome, "projects", "demo-proj"),
    },
    ctx
  );
  check("new_project registra", np.ok && loadProjects().projects.length === 1);
  check("new_project crea agents.md", existsSync(join(harnessHome, "projects", "demo-proj", "agents.md")));
  check("new_project crea features.json", existsSync(join(harnessHome, "projects", "demo-proj", "features.json")));
  check("new_project crea init.sh", existsSync(join(harnessHome, "projects", "demo-proj", "init.sh")));
  check("new_project crea progress/", existsSync(join(harnessHome, "projects", "demo-proj", "progress")));

  // switch_project
  const sw = await switchProjectTool.run({ project_id: "demo-proj" }, ctx);
  check("switch_project fija activo", sw.ok && loadProjects().active === "demo-proj");

  // task_update crea y actualiza
  const ctxDemo = { workingDir: join(harnessHome, "projects", "demo-proj"), projectId: "demo-proj" };
  const t1 = await taskUpdateTool.run(
    { title: "primera tarea", acceptance: ["criterio A"], assignee: "developer" },
    ctxDemo
  );
  check("task_update crea tarea", t1.ok);
  const tl = await taskListTool.run({}, ctxDemo);
  check("task_list lista la tarea", tl.ok && tl.output.includes("primera tarea"));

  // --- gateway interactivo simulado (solo patrón deny) ---
  const v = await approveOrAsk("shutdown ahora", base);
  check("gateway deniega shutdown", !v.allowed);

  // --- provider factory ---
  const p = createProvider();
  check("provider factory devuelve provider", typeof p.chat === "function");

  // limpieza (Windows no permite borrar el cwd: salir primero)
  process.chdir(tmpdir());
  rmSync(base, { recursive: true, force: true });

  console.log(`\nSelftest: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
