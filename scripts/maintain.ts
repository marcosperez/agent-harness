/**
 * scripts/maintain.ts — corre el Agente de Mantenimiento del Arnés.
 * Uso: npm run maintain [-- "foco opcional, ej: revisar gateway"]
 */
import { agentLoop } from "../src/core/loop.js";
import { ROLES } from "../src/roles/profiles.js";
import { providerRef } from "../src/roles/runner.js";
import { registry } from "../src/tools/index.js";
import { config } from "../src/config.js";

async function main(): Promise<void> {
  const foco = process.argv.slice(2).join(" ") || "auditoría general del arnés";

  const profile = ROLES.maintainer;
  const system = [
    profile.system,
    "",
    `working_dir (raíz del arnés): ${config.root}`,
    "Objetivo de esta corrida:",
    foco,
  ].join("\n");

  const result = await agentLoop({
    provider: providerRef.provider,
    tools: registry.forAllowlist(profile.tools),
    system,
    history: [
      {
        role: "user",
        content:
          `Corré una auditoría de mantenimiento: ${foco}. ` +
          "Pasos: 1) tsc --noEmit, 2) npm run selftest, 3) revisar código muerto o duplicado, " +
          "4) verificar patrones del gateway. Reportá hallazgos y, si corresponde, aplicá fixes con verificación.",
      },
    ],
    workingDir: config.root,
    projectId: "harness",
    maxTurns: profile.maxTurns,
  });

  console.log(`\n=== MANTENIMIENTO (turnos=${result.turns}) ===\n${result.reply}`);
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
