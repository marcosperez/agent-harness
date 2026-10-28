/**
 * Tool bash: ejecuta comandos de shell dentro del working_dir con timeout.
 * KISS: whitelist de binarios comunes; el gateway decide antes de ejecutar.
 */
import { spawn } from "node:child_process";
import { textResult, type Tool, type ToolContext } from "./tool.js";
import { config } from "../config.js";
import { approveOrAsk } from "../gateway.js";

/** Binarios permitidos como primer token del comando. */
const ALLOWED_BINARIES = new Set([
  "node", "npm", "npx", "git", "ls", "dir", "cat", "head", "tail", "grep",
  "rg", "find", "echo", "pwd", "wc", "sort", "uniq", "diff", "stat",
  "tsc", "vitest", "curl", "mkdir", "cp", "mv", "sed", "awk", "tr", "cut",
  "python", "python3", "pip", "pytest", "go", "cargo", "dotnet",
  "powershell", "pwsh", "cmd", "type", "where", "tee",
]);

export const bashTool: Tool = {
  name: "bash",
  description:
    "Ejecuta un comando de shell en el working_dir del proyecto. " +
    "Parámetros: command (string), timeout_ms (opcional). " +
    "Devuelve stdout+stderr y exit code. Los comandos peligrosos pasan por aprobación previa.",
  parameters: {
    type: "object",
    properties: {
      command: { type: "string" },
      timeout_ms: { type: "number" },
    },
    required: ["command"],
  },

  async run(args, ctx: ToolContext) {
    const command = typeof args.command === "string" ? args.command.trim() : "";
    if (!command) return textResult(false, "falta 'command'");

    const verdict = await approveOrAsk(command, ctx.workingDir);
    if (!verdict.allowed) {
      return textResult(false, `GATE: comando bloqueado: ${verdict.reason}`);
    }

    const first = command.split(/\s+/)[0]?.toLowerCase() ?? "";
    const bin = first.split(/[\\/]/).pop() ?? first;
    if (!ALLOWED_BINARIES.has(bin) && !bin.endsWith(".sh") && !bin.endsWith(".cmd")) {
      return textResult(false, `GATE: binario no permitido: ${bin}`);
    }

    return await runShell(command, ctx.workingDir, args);
  },
};

function runShell(
  command: string,
  cwd: string,
  args: Record<string, unknown>
): Promise<{ ok: boolean; output: string }> {
  const timeout = Math.min(600_000, Math.max(1_000, Number(args.timeout_ms) || config.bashTimeoutMs));

  return new Promise((resolvePromise) => {
    const isWin = process.platform === "win32";
    const child = spawn(isWin ? "cmd.exe" : "bash", isWin ? ["/c", command] : ["-lc", command], {
      cwd,
      windowsHide: true,
      env: { ...process.env },
    });

    let out = "";
    const BUDGET = 16_000;
    child.stdout.on("data", (d: Buffer) => {
      if (out.length < BUDGET) out += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      if (out.length < BUDGET) out += d.toString("utf8");
    });

    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        child.kill("SIGKILL");
        resolvePromise({
          ok: false,
          output: `TIMEOUT ${timeout}ms\n` + out.slice(0, BUDGET),
        });
      }
    }, timeout);

    child.on("error", (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolvePromise({ ok: false, output: `spawn error: ${err.message}` });
    });

    child.on("close", (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const body = out.length >= BUDGET ? out.slice(0, BUDGET) + "\n...[truncado]" : out;
      resolvePromise({ ok: code === 0, output: `exit ${code}\n${body}` });
    });
  });
}
