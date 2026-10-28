/**
 * Agente Jefe: recibe la petición del canal, fija proyecto activo y delega.
 * Historia de conversación en memoria + estado del proyecto en archivos.
 */
import type { ChatMessage } from "../types.js";
import { agentLoop } from "./loop.js";
import { ROLES } from "../roles/profiles.js";
import { providerRef } from "../roles/runner.js";
import { registry } from "../tools/index.js";
import { loadProjects, saveProjects, activeProject } from "../projects.js";
import { readText } from "../util/files.js";
import { join } from "node:path";

/** Historial en memoria por canal (se reinicia al reiniciar el arnés). */
const history = new Map<string, ChatMessage[]>();
const HISTORY_LIMIT = 24; // mensajes guardados (12 ida y vuelta)

/** Detecta /switch_project y lo aplica fuera del LLM (comando explícito). */
function applyExplicitCommand(text: string): string | null {
  const m = text.match(/^\/switch_project\s+([a-z0-9-]+)\s*$/i);
  if (!m) return null;
  const reg = loadProjects();
  const found = reg.projects.find((p) => p.id === m[1]);
  if (!found) return `No existe el proyecto "${m[1]}". Disponibles: ${reg.projects.map((p) => p.id).join(", ") || "(ninguno)"}`;
  reg.active = found.id;
  saveProjects(reg);
  return `Proyecto activo: ${found.id} (${found.path})`;
}

/** Detección automática simple: si el texto menciona el id de un proyecto, lo fija. */
function autoDetectProject(text: string): void {
  const reg = loadProjects();
  if (reg.active) return;
  const hit = reg.projects.find((p) => new RegExp(`\\b${p.id}\\b`, "i").test(text));
  if (hit) {
    reg.active = hit.id;
    saveProjects(reg);
  }
}

/** Contexto liviano que se inyecta en cada turno del Jefe. */
function chiefContext(): string {
  const reg = loadProjects();
  const active = reg.active
    ? reg.projects.find((p) => p.id === reg.active)
    : undefined;

  if (!active) {
    return [
      "ESTADO: no hay proyecto activo.",
      "Proyectos registrados:",
      reg.projects.map((p) => `- ${p.id}: ${p.name} — ${p.description}`).join("\n") || "(ninguno)",
      "Si el pedido referencia uno de estos, activalo con switch_project.",
      "Si es un proyecto nuevo, registralo con new_project.",
    ].join("\n");
  }

  const agentsMd = readText(join(active.path, "agents.md"), "(sin agents.md)");
  const features = readText(join(active.path, "features.json"), '(sin features.json)');
  const capped = (t: string, max: number) =>
    t.length > max ? t.slice(0, max) + "\n...[truncado]" : t;

  return [
    `ESTADO: proyecto activo = ${active.id} (${active.path})`,
    `Descripción: ${active.description}`,
    "",
    "=== agents.md ===",
    capped(agentsMd, 6000),
    "",
    "=== features.json ===",
    capped(features, 4000),
    "",
    "Comandos: /switch_project <id> cambia de proyecto (fuera del LLM).",
  ].join("\n");
}

export async function handleChiefTurn(
  text: string,
  channel = "cli"
): Promise<string> {
  // 1) comandos explícitos (no gastan LLM)
  const cmdResult = applyExplicitCommand(text);
  if (cmdResult !== null) return cmdResult;

  // 2) detección automática si no hay activo
  autoDetectProject(text);

  // 3) bucle interno del Jefe
  const profile = ROLES.chief;
  const project = activeProject();
  const ctx = {
    workingDir: project?.path ?? config.root,
    projectId: project?.id ?? "",
  };

  const key = channel;
  const msgs = history.get(key) ?? [];
  msgs.push({ role: "user", content: text });

  const system = [profile.system, "", chiefContext()].join("\n\n");

  const result = await agentLoop({
    provider: providerRef.provider,
    tools: registry.forAllowlist(profile.tools),
    system,
    history: msgs,
    workingDir: ctx.workingDir,
    projectId: ctx.projectId,
    maxTurns: profile.maxTurns,
  });

  // guardar la ida y la vuelta
  msgs.push({ role: "assistant", content: result.reply });
  while (msgs.length > HISTORY_LIMIT) msgs.shift();
  history.set(key, msgs);

  return result.reply;
}

import { config } from "../config.js";
