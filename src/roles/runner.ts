/**
 * Runner de subagentes: instancia roles con contexto limpio y working_dir fijo.
 */
import type { DelegateRequest } from "../types.js";
import type { ToolContext } from "../tools/tool.js";
import { agentLoop } from "../core/loop.js";
import { ROLES } from "./profiles.js";
import { registry } from "../tools/index.js";
import { textResult } from "../tools/tool.js";
import type { ToolResult } from "../types.js";

export async function runSubagent(req: DelegateRequest, ctx: ToolContext): Promise<ToolResult> {
  const profile = ROLES[req.role];
  if (!profile) {
    return textResult(false, `rol sin perfil: ${req.role}`);
  }

  const subCtx: ToolContext = {
    workingDir: ctx.workingDir, // aislado SIEMPRE al proyecto activo
    projectId: ctx.projectId,
  };

  const tools = registry.forAllowlist(profile.tools);
  const system = [
    profile.system,
    "",
    `Proyecto activo: ${ctx.projectId}`,
    `working_dir (NO salís de esta carpeta): ${ctx.workingDir}`,
  ].join("\n");

  const userMsg = [
    `Objetivo: ${req.goal}`,
    req.brief ? `Contexto y criterios:\n${req.brief}` : "",
    `Presupuesto: máximo ${req.maxTurns ?? profile.maxTurns} iteraciones.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const result = await agentLoop({
      provider: providerRef.provider,
      tools,
      system,
      history: [{ role: "user", content: userMsg }],
      workingDir: subCtx.workingDir,
      projectId: subCtx.projectId,
      maxTurns: req.maxTurns ?? profile.maxTurns,
    });

    return textResult(
      true,
      `[${req.role}] turnos=${result.turns}\n\n${result.reply}`
    );
  } catch (err) {
    return textResult(false, `[${req.role}] falló: ${String((err as Error).message)}`);
  }
}

/** Referencia al provider (evita import circular con index del core). */
class ProviderRef {
  provider: import("../types.js").Provider;
  constructor(p: import("../types.js").Provider) {
    this.provider = p;
  }
}
export const providerRef = new ProviderRef(createDefault());

import { createProvider } from "../providers/index.js";
function createDefault() {
  return createProvider();
}
