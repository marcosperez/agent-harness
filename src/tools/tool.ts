/**
 * Interfaz Tool + registro compartido.
 */
import type { ToolResult } from "../types.js";

export interface Tool {
  name: string;
  description: string;
  /** JSON Schema de los parámetros (formato OpenAI). */
  parameters: Record<string, unknown>;
  /** Ejecuta con working_dir fijo; nunca debe lanzar: devuelve ToolResult. */
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

/** Contexto de ejecución: el working_dir aislado del agente. */
export interface ToolContext {
  workingDir: string;
  projectId: string;
}

export function textResult(ok: boolean, output: string): ToolResult {
  return { ok, output };
}

/** Registro de herramientas disponibles. */
export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`tool duplicada: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  /** Herramientas filtradas por allowlist de rol. */
  forAllowlist(allow: string[]): Tool[] {
    return allow.map((n) => this.tools.get(n)).filter((t): t is Tool => !!t);
  }
}
