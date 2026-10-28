/**
 * Tools de gestión de proyectos y tareas.
 * - switch_project: fija el proyecto activo (lazy loading del resto).
 * - task_update: agrega o actualiza tareas del backlog (features.json).
 * - task_list: lista el backlog sin leer código.
 */
import { join, dirname } from "node:path";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Tool, ToolContext } from "./tool.js";
import { textResult } from "./tool.js";
import type { FeatureTask, ProjectMeta } from "../types.js";
import { readJson, writeJson, writeTextAtomic, shortId } from "../util/files.js";
import { loadProjects, saveProjects } from "../projects.js";
import { markSeen } from "./write-file.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function featuresPath(ctx: ToolContext): string {
  return join(ctx.workingDir, "features.json");
}

function upsertTask(ctx: ToolContext, patch: Partial<FeatureTask> & { title?: string }): string {
  const path = featuresPath(ctx);
  const file = readJson<{ project: string; tasks: FeatureTask[] }>(path, {
    project: ctx.projectId,
    tasks: [],
  });

  let id = patch.id ?? "";
  const tasks = file.tasks ?? [];
  let existing = id ? tasks.find((t) => t.id === id) : undefined;

  if (existing) {
    Object.assign(existing, patch, { id: existing.id });
  } else {
    id = shortId("t");
    existing = {
      id,
      title: patch.title ?? "(sin título)",
      status: patch.status ?? "pendiente",
      acceptance: patch.acceptance ?? [],
      assignee: patch.assignee,
      notes: patch.notes,
    };
    tasks.push(existing);
  }

  writeJson(path, { project: file.project || ctx.projectId, tasks });
  return id;
}

/** switch_project */
export const switchProjectTool: Tool = {
  name: "switch_project",
  description:
    "Fija el proyecto activo del arnés. Parámetros: project_id. " +
    "Con id vacío lista los proyectos disponibles. No carga archivos del proyecto (lazy loading).",
  parameters: {
    type: "object",
    properties: { project_id: { type: "string" } },
  },

  async run(args) {
    const id = String(args.project_id ?? "").trim();
    const reg = loadProjects();

    if (!id) {
      const lines = reg.projects.map(
        (p) => `- ${p.id}: ${p.name} — ${p.description} (${p.path})`
      );
      return textResult(
        true,
        reg.projects.length
          ? "Proyectos registrados:\n" + lines.join("\n")
          : "No hay proyectos registrados. Creá uno con new_project."
      );
    }

    const found = reg.projects.find((p) => p.id === id);
    if (!found) {
      return textResult(
        false,
        `No existe el proyecto "${id}". Disponibles: ${reg.projects.map((p) => p.id).join(", ") || "(ninguno)"}`
      );
    }

    reg.active = id;
    saveProjects(reg);
    return textResult(true, `Proyecto activo: ${id} (${found.path})`);
  },
};

/** new_project (complemento de switch_project: alta en el registro). */
export const newProjectTool: Tool = {
  name: "new_project",
  description:
    "Registra un proyecto nuevo en projects.json y crea su estructura aislada " +
    "(agents.md, features.json, init.sh, progress/). Parámetros: id, name, description, path (opcional).",
  parameters: {
    type: "object",
    properties: {
      id: { type: "string", description: "slug corto (a-z0-9-)" },
      name: { type: "string" },
      description: { type: "string" },
      path: { type: "string", description: "ruta absoluta; default: <harness>/projects/<id>" },
    },
    required: ["id", "name", "description"],
  },

  async run(args) {
    const id = String(args.id ?? "").trim();
    const name = String(args.name ?? "").trim();
    const description = String(args.description ?? "").trim();
    let path = String(args.path ?? "").trim();

    if (!/^[a-z0-9-]{2,40}$/.test(id)) {
      return textResult(false, "id inválido: usar slug corto (a-z0-9-, 2-40 chars)");
    }
    if (!name || !description) {
      return textResult(false, "falta 'name' o 'description'");
    }

    const reg = loadProjects();
    if (reg.projects.some((p) => p.id === id)) {
      return textResult(false, `ya existe un proyecto con id "${id}"`);
    }

    if (!path) {
      path = join(ROOT, "projects", id);
    }
    path = path.replace(/\\/g, "/");
    if (!existsSync(path)) {
      mkdirSync(path, { recursive: true });
    }

    const meta: ProjectMeta = { id, name, path, description };
    reg.projects.push(meta);
    if (!reg.active) reg.active = id;
    saveProjects(reg);

    scaffoldProject(path, id);
    return textResult(true, `Proyecto "${name}" creado en ${path} y registrado como ${id}.`);
  },
};

/** task_update */
export const taskUpdateTool: Tool = {
  name: "task_update",
  description:
    "Agrega o actualiza tareas del backlog (features.json) del proyecto activo. " +
    "Parámetros: id (para actualizar; si falta, crea), title, status (pendiente|en_progreso|completada), " +
    "acceptance (array de criterios), assignee (explorer|developer|qa|maintainer), notes.",
  parameters: {
    type: "object",
    properties: {
      id: { type: "string" },
      title: { type: "string" },
      status: { type: "string", enum: ["pendiente", "en_progreso", "completada"] },
      acceptance: { type: "array", items: { type: "string" } },
      assignee: { type: "string", enum: ["explorer", "developer", "qa", "maintainer"] },
      notes: { type: "string" },
    },
  },

  async run(args, ctx: ToolContext) {
    if (!ctx.projectId) {
      return textResult(false, "No hay proyecto activo (switch_project primero).");
    }
    const patch: Partial<FeatureTask> & { title?: string } = {};
    if (typeof args.id === "string" && args.id) patch.id = args.id;
    if (typeof args.title === "string") patch.title = args.title;
    if (typeof args.status === "string") patch.status = args.status as FeatureTask["status"];
    if (Array.isArray(args.acceptance)) patch.acceptance = args.acceptance.map(String);
    if (typeof args.assignee === "string") patch.assignee = args.assignee as FeatureTask["assignee"];
    if (typeof args.notes === "string") patch.notes = args.notes;

    const id = upsertTask(ctx, patch);
    return textResult(true, `Tarea ${id} guardada en ${featuresPath(ctx)}`);
  },
};

/** task_list */
export const taskListTool: Tool = {
  name: "task_list",
  description: "Lista el backlog de tareas (features.json) del proyecto activo, sin leer código.",
  parameters: { type: "object", properties: {} },

  async run(_args, ctx: ToolContext) {
    const file = readJson<{ project: string; tasks: FeatureTask[] }>(featuresPath(ctx), {
      project: ctx.projectId,
      tasks: [],
    });
    if (!file.tasks.length) {
      return textResult(true, "Backlog vacío. Agregá tareas con task_update.");
    }
    const lines = file.tasks.map(
      (t) =>
        `- [${t.status}] ${t.id} ${t.title}` +
        (t.assignee ? ` (${t.assignee})` : "") +
        (t.acceptance.length ? `\n    aceptación: ${t.acceptance.join(" | ")}` : "")
    );
    return textResult(true, `Backlog de ${file.project}:\n` + lines.join("\n"));
  },
};

/** Crea la estructura mínima del proyecto si falta algo. */
function scaffoldProject(path: string, id: string): void {
  mkdirSync(join(path, "progress"), { recursive: true });

  const agentsMd = join(path, "agents.md");
  if (!existsSync(agentsMd)) {
    writeTextAtomic(
      agentsMd,
      [
        `# agents.md — ${id}`,
        "",
        "<!-- Reglas, convenciones y protocolos locales del proyecto (< 200 líneas). -->",
        "## Stack",
        "- (completar: framework, versiones, comandos)",
        "## Convenciones",
        "- TypeScript estricto. KISS: la solución más simple que funciona.",
        "## Protocolo",
        "- Correr `./init.sh` antes de dar una tarea por terminada.",
        "",
      ].join("\n")
    );
  }

  const features = join(path, "features.json");
  if (!existsSync(features)) {
    writeJson(features, { project: id, tasks: [] });
  }

  const initSh = join(path, "init.sh");
  if (!existsSync(initSh)) {
    writeTextAtomic(
      initSh,
      [
        "#!/usr/bin/env bash",
        `# Verificación técnica local del proyecto ${id}.`,
        "# El Agente QA ejecuta este script; exit 0 = proyecto sano.",
        "set -e",
        'cd "$(dirname "$0")"',
        "",
        'echo "[init.sh] sin pasos definidos todavía — editar este script"',
        "",
      ].join("\n")
    );
  }
}
