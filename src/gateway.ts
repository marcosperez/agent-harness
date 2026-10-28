/**
 * Gateway de seguridad: filtros de aprobación previa antes de ejecutar
 * comandos bash o acciones destructivas.
 */
import { createInterface } from "node:readline";

/** Patrones que NUNCA pasan. */
const DENY_PATTERNS: RegExp[] = [
  /rm\s+-rf\s+\/(?:\s|$)/, // rm -rf / (raíz)
  /rm\s+-rf\s+~/,
  /:\(\)\{.*\};:/, // fork bomb
  /mkfs(\.|\s)/,
  /dd\s+if=.*of=\/dev\//,
  /shutdown|reboot|halt/,
  /reg(istry)?\s+(delete|add)\s+HKLM/,
  /vssadmin\s+delete\s+shadows/,
  /cipher\s+\/w/,
  /del\s+\/[sq]\s+\/f\s+[a-z]:\\\s*$/i,
];

/** Patrones que requieren aprobación explícita. */
const RISKY_PATTERNS: RegExp[] = [
  /rm\s+-r?f?\s/,
  /rmdir|rd\s+/,
  /git\s+push/,
  /git\s+reset\s+--hard/,
  /npm\s+(install|i|uninstall|ci)/,
  /pip\s+(install|uninstall)/,
  /docker\s+(stop|kill|rm|prune|down)/,
  /taskkill|Stop-Process/,
  /kill( |$)/,
  /curl\s+.*\|\s*(ba)?sh/,
  />|>>/, // redirección que sobrescribe archivos
  /del\s|erase\s/i,
  /move|ren\s/i,
];

export interface ApprovalVerdict {
  allowed: boolean;
  reason?: string;
}

function matches(patterns: RegExp[], cmd: string): boolean {
  return patterns.some((re) => re.test(cmd));
}

/**
 * Decide si un comando puede ejecutarse.
 * En modo auto-approve (HARNESS_AUTO_APPROVE=1) los RISKY pasan sin preguntar.
 * En modo interactivo se le pregunta al humano por stdin.
 */
export async function approveOrAsk(cmd: string, cwd: string): Promise<ApprovalVerdict> {
  if (matches(DENY_PATTERNS, cmd)) {
    return { allowed: false, reason: "patrón prohibido (destructivo para el sistema)" };
  }
  if (!matches(RISKY_PATTERNS, cmd)) return { allowed: true };

  if (config.autoApprove) return { allowed: true, reason: "auto-approve" };

  // Pregunta interactiva al humano por consola.
  return await new Promise<ApprovalVerdict>((resolvePromise) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    process.stdout.write(
      `\n[APROBACIÓN] cwd=${cwd}\n  ${cmd}\n  ¿Ejecutar? (s/n, Enter=s): `
    );
    rl.question("", (ans) => {
      rl.close();
      const ok = !ans.trim() || /^s(í|si)?$/i.test(ans.trim());
      resolvePromise({ allowed: ok, reason: ok ? "aprobado por humano" : "rechazado por humano" });
    });
  });
}

import { config } from "./config.js";
