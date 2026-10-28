/**
 * Tool write_file: escritura de archivos locales con salvaguardas.
 * - Solo escribe dentro del proyecto (resuelve y valida path).
 * - Overwrite exige ver el contenido actual (read_file) en esta sesión.
 * - Nunca borra.
 */
import { resolve, dirname } from "node:path";
import { mkdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { textResult, type Tool, type ToolContext } from "./tool.js";

/** Paths vistos por read_file en esta sesión, por working_dir. */
const seen = new Map<string, Set<string>>();

export function markSeen(workDir: string, abs: string): void {
  let set = seen.get(workDir);
  if (!set) {
    set = new Set();
    seen.set(workDir, set);
  }
  set.add(abs);
}

export const writeFileTool: Tool = {
  name: "write_file",
  description:
    "Crea o sobrescribe un archivo de texto dentro del working_dir. " +
    "Parámetros: path (relativo al working_dir), content (texto completo). " +
    "Para sobrescribir un archivo existente debiste leerlo antes con read_file en esta sesión. " +
    "No borra ni reemplaza dentro del contenido.",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string" },
      content: { type: "string" },
    },
    required: ["path", "content"],
  },

  async run(args, ctx: ToolContext) {
    const raw = typeof args.path === "string" ? args.path : "";
    const content = typeof args.content === "string" ? args.content : "";
    if (!raw) return textResult(false, "falta 'path'");

    const abs = resolve(ctx.workingDir, raw);
    if (!abs.startsWith(resolve(ctx.workingDir))) {
      return textResult(false, `path fuera del proyecto: ${abs}`);
    }

    let existed = false;
    try {
      statSync(abs);
      existed = true;
    } catch {
      /* nuevo archivo */
    }

    if (existed) {
      const ok = seen.get(ctx.workingDir)?.has(abs) ?? false;
      if (!ok) {
        return textResult(
          false,
          `"${raw}" ya existe. Primero hacé read_file de él (en esta sesión) y volvé a escribir.`
        );
      }
      const prev = readFileSync(abs, "utf8");
      if (prev === content) {
        return textResult(true, `sin cambios: ${abs}`);
      }
    }

    try {
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content, "utf8");
    } catch (err) {
      return textResult(false, `no se pudo escribir: ${String((err as Error).message)}`);
    }
    markSeen(ctx.workingDir, abs); // reescribir sin releer ahora es válido
    return textResult(true, `escrito: ${abs} (${content.length} bytes)`);
  },
};
