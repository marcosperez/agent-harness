/**
 * Configuración por entorno (leída una sola vez).
 * Carga .env manualmente para evitar dependencia de dotenv.
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadDotEnv(): void {
  try {
    const raw = readFileSync(join(ROOT, ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq <= 0) continue;
      const key = t.slice(0, eq).trim();
      let val = t.slice(eq + 1).trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    /* sin .env es válido */
  }
}
loadDotEnv();

function str(key: string, def = ""): string {
  return process.env[key] ?? def;
}
function num(key: string, def: number): number {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : def;
}
function bool(key: string, def: string): boolean {
  const v = process.env[key];
  return v === undefined ? def === "1" : v === "1";
}

export const config = {
  root: ROOT,

  // Provider LLM
  provider: str("HARNESS_PROVIDER", "ollama"),
  baseUrl: str("HARNESS_BASE_URL", "http://localhost:11434/v1"),
  apiKey: str("HARNESS_API_KEY"),
  model: str("HARNESS_MODEL", "qwen3:8b"),
  maxTokens: num("HARNESS_MAX_TOKENS", 2048),
  // 1 = apagar el razonamiento del modelo (sufijo /no_think). Default: OFF.
  noThink: bool("HARNESS_NO_THINK", "0"),

  // Límites generales
  chiefMaxTurns: num("HARNESS_CHIEF_MAX_TURNS", 12),
  subagentMaxTurns: num("HARNESS_SUBAGENT_MAX_TURNS", 10),
  bashTimeoutMs: num("HARNESS_BASH_TIMEOUT_MS", 120_000),

  // Gateway de seguridad
  autoApprove: str("HARNESS_AUTO_APPROVE", "0") === "1",

  // Telegram
  telegramToken: str("HARNESS_TELEGRAM_TOKEN"),
  telegramChatId: str("HARNESS_TELEGRAM_CHAT_ID"),
} as const;

export type Config = typeof config;
