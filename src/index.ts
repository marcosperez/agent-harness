/**
 * Entry point del arnés.
 * Uso:
 *   node dist/index.js            → REPL CLI
 *   node dist/index.js --telegram → long-polling de Telegram
 *   node dist/index.js --once "pedido" → una vuelta y sale (útil para pruebas)
 */
import { startCli } from "./channels/cli.js";
import { startTelegram } from "./channels/telegram.js";
import { handleChiefTurn } from "./core/chief.js";
import { config } from "./config.js";

function banner(): void {
  console.log(`Arnés de agentes — provider=${config.provider} model=${config.model}`);
  console.log(`Raíz del arnés: ${config.root}`);
}

async function main(): Promise<void> {
  const argOneShot = process.argv.findIndex((a) => a === "--once");
  if (argOneShot !== -1) {
    const pedido = process.argv[argOneShot + 1];
    if (!pedido) {
      console.error("Uso: --once \"pedido\"");
      process.exit(2);
    }
    const reply = await handleChiefTurn(pedido, "oneshot");
    console.log(reply);
    return;
  }

  if (process.argv.includes("--telegram")) {
    banner();
    await startTelegram();
    return;
  }

  banner();
  startCli();
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
