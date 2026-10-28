/**
 * Tool read_file: lectura acotada de archivos locales.
 * KISS: offset/limit por líneas, sin glob ni búsqueda.
 */
import { resolve } from "node:path";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { textResult, type Tool, type ToolContext } from "./tool.js";

const MAX_BYTES = 24_000;

export const readFileTool: Tool = {
  name: "read_file",
  description:
    "Lee un archivo de texto local (acotado por líneas). " +
    "Parámetros: path (relativo al working_dir), offset (línea 1-index, default 1), limit (default 200).",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string" },
      offset: { type: "number", description: "línea inicial (1-index)" },
      limit: { type: "number", description: "cant. de líneas" },
    },
    required: ["path"],
  },

  async run(args, ctx: ToolContext) {
    const raw = typeof args.path === "string" ? args.path : "";
    if (!raw) return textResult(false, "falta 'path'");
    const abs = resolve(ctx.workingDir, raw);

    const offset = Math.max(1, Number(args.offset) || 1);
    const limit = Math.min(2000, Math.max(1, Number(args.limit) || 200));

    const rl = createInterface({
      input: createReadStream(abs, { encoding: "utf8" }),
      crlfDelay: Infinity,
    });

    const lines: string[] = [];
    let n = 0;
    let bytes = 0;
    let truncated = false;

    try {
      for await (const line of rl) {
        n += 1;
        if (n < offset) continue;
        if (lines.length >= limit || bytes + line.length > MAX_BYTES) {
          truncated = true;
          break;
        }
        lines.push(`${n}|${line}`);
        bytes += line.length + 1;
      }
    } catch (err) {
      return textResult(false, `no se pudo leer: ${String((err as Error).message)}`);
    }

    if (n === 0) return textResult(false, `archivo vacío o inexistente: ${abs}`);
    const head = `# ${abs} (${n} líneas totales)\n`;
    const tail = truncated
      ? `\n... truncado en línea ${offset + lines.length - 1} (offset=${offset} limit=${limit} para seguir)`
      : "";
    return textResult(true, head + lines.join("\n") + tail);
  },
};
