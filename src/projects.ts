/**
 * Registro global de proyectos (projects.json en la raíz del arnés).
 */
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Project } from "./types.js";
import { readJson, writeJson } from "./util/files.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function registryPath(): string {
  // HARNESS_HOME permite aislar el registro (selftest, multi-instancia).
  return join(process.env.HARNESS_HOME ?? ROOT, "projects.json");
}

export function loadProjects(): Project {
  return readJson<Project>(registryPath(), { active: null, projects: [] });
}

export function saveProjects(reg: Project): void {
  writeJson(registryPath(), reg);
}

/** Proyecto activo (o null). */
export function activeProject(): { id: string; path: string } | null {
  const reg = loadProjects();
  if (!reg.active) return null;
  const p = reg.projects.find((x) => x.id === reg.active);
  return p ? { id: p.id, path: p.path } : null;
}
