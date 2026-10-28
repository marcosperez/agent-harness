/**
 * Tool delegate_tool: instancia un subagente con contexto limpio.
 * El working_dir del subagente se fija SIEMPRE al proyecto activo.
 */
import type { Tool, ToolContext } from "./tool.js";
import { textResult } from "./tool.js";
import type { DelegateRequest, SubagentRole } from "../types.js";
import { runSubagent } from "../roles/runner.js";

const ROLES: SubagentRole[] = ["explorer", "developer", "qa", "maintainer"];

export const delegateTool: Tool = {
  name: "delegate_tool",
  description:
    "Delega un objetivo a un subagente especializado con ventana de contexto limpia. " +
    "Roles: explorer (analiza y documenta, no modifica), developer (implementa React/Node+TS), " +
    "qa (audita calidad y ejecuta init.sh), maintainer (audita el propio arnés). " +
    "Parámetros: role, goal, brief (contexto/criterios), max_turns.",
  parameters: {
    type: "object",
    properties: {
      role: { type: "string", enum: ROLES },
      goal: { type: "string", description: "objetivo concreto y medible" },
      brief: { type: "string", description: "contexto: criterios de aceptación, paths, hallazgos" },
      max_turns: { type: "number" },
    },
    required: ["role", "goal"],
  },

  async run(args, ctx: ToolContext) {
    const role = String(args.role) as SubagentRole;
    const goal = String(args.goal ?? "");
    const brief = typeof args.brief === "string" ? args.brief : "";
    const maxTurns = Math.max(1, Number(args.max_turns) || 12);

    if (!ROLES.includes(role)) {
      return textResult(false, `rol inválido: ${args.role}. Válidos: ${ROLES.join(", ")}`);
    }
    if (!goal.trim()) {
      return textResult(false, "falta 'goal'");
    }

    const req: DelegateRequest = { role, goal, brief, maxTurns };
    return await runSubagent(req, ctx);
  },
};
