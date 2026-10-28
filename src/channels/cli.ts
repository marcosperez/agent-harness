/**
 * Canal CLI: REPL interactivo por consola.
 * Comandos: /switch_project <id> · /new_project id|name|desc · /tasks · /exit
 */
import { createInterface } from "node:readline";
import { handleChiefTurn } from "../core/chief.js";

export function startCli(): void {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "arness> ",
  });

  console.log("Arnés de agentes — CLI. /exit para salir, /switch_project <id> para cambiar de proyecto.");
  rl.prompt();

  rl.on("line", async (line) => {
    const text = line.trim();
    if (!text) {
      rl.prompt();
      return;
    }
    if (text === "/exit" || text === "/quit") {
      rl.close();
      process.exit(0);
    }
    try {
      const reply = await handleChiefTurn(text);
      console.log(`\n${reply}\n`);
    } catch (err) {
      console.error(`[error] ${String((err as Error).message)}`);
    }
    rl.prompt();
  });

  rl.on("close", () => process.exit(0));
}
