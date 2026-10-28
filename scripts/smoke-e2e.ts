/**
 * Smoke test E2E sin LLM real: levanta un server OpenAI-compat de mentira con un
 * guion determinista que ejercita:
 *   1) Jefe hace tool_call (new_project) → resultado → delega (delegate_tool).
 *   2) Explorer (subagente) hace read_file → final del subagente.
 *   3) Resultado del subagente vuelve al Jefe → respuesta final al canal.
 * Verifica: provider HTTP, loop, tools, delegación aislada con contexto limpio.
 * Correr con: npx tsx scripts/smoke-e2e.ts
 */
import { createServer, type Server } from "node:http";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { mkdirSync, rmSync, existsSync } from "node:fs";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const PORT = 18923;
let calls = 0;
/** Todo lo que el mock vio en los mensajes (para asertar el ida y vuelta). */
const saw: string[] = [];

type MockReply = Record<string, unknown>;
/** Guion de respuestas por número de llamada (jefe y subagentes comparten server). */
const script: MockReply[] = [];

function toolCall(id: string, name: string, args: Record<string, unknown>): MockReply {
  return {
    choices: [
      {
        message: {
          role: "assistant",
          content: "",
          tool_calls: [
            { id, type: "function", function: { name, arguments: JSON.stringify(args) } },
          ],
        },
      },
    ],
  };
}
function finalText(text: string): MockReply {
  return { choices: [{ message: { role: "assistant", content: text } }] };
}

async function main(): Promise<void> {
  // Sandbox aislado
  const base = join(tmpdir(), `harness-smoke-${Date.now()}`);
  const harnessHome = join(base, "harness-home");
  const projDir = join(harnessHome, "projects", "demo");
  mkdirSync(harnessHome, { recursive: true });
  process.env.HARNESS_HOME = harnessHome;
  process.env.HARNESS_PROVIDER = "openai";
  process.env.HARNESS_BASE_URL = `http://localhost:${PORT}/v1`;
  process.env.HARNESS_MODEL = "mock-1";
  process.env.HARNESS_AUTO_APPROVE = "1";

  const server: Server = createServer((req, res) => {
    if (!req.url?.includes("/chat/completions")) {
      res.writeHead(404).end();
      return;
    }
    let body = "";
    req.on("data", (d: Buffer) => (body += d.toString()));
    req.on("end", () => {
      calls++;
      const parsed = JSON.parse(body) as {
        messages: Array<{ role: string; content: unknown }>;
      };
      for (const m of parsed.messages) {
        saw.push(typeof m.content === "string" ? m.content : JSON.stringify(m.content));
      }
      const reply = script[calls - 1] ?? finalText("sin guion");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((r) => server.listen(PORT, () => r()));

  // ---- Guion ----
  // Jefe #1: registra el proyecto (y lo activa) en una sola llamada.
  script.push(
    toolCall("c1", "new_project", {
      id: "demo",
      name: "Demo",
      description: "smoke",
      path: projDir,
    })
  );
  // Jefe #2: delega al explorer.
  script.push(toolCall("c2", "delegate_tool", { role: "explorer", goal: "mirar el proyecto" }));
  // Explorer #1: lee agents.md (creado por el scaffold de new_project).
  script.push(toolCall("e1", "read_file", { path: "agents.md" }));
  // Explorer #2: final del subagente.
  script.push(finalText("EXPLORER-OK: agents.md existe y es legible"));
  // Jefe #3: respuesta final.
  script.push(finalText("CHIEF-OK: delegación verificada"));

  // Import tarde: lee las env vars del provider al instanciar.
  const chief = await import("../src/core/chief.js");
  const reply = await chief.handleChiefTurn("prepará el proyecto demo", "smoke");

  check("5 llamadas al mock (2 jefe + 2 explorer + 1 jefe final)", calls === 5, `calls=${calls}`);
  check(
    "el jefe recibió el resultado del subagente",
    saw.some((c) => c.includes("EXPLORER-OK"))
  );
  check(
    "el subagente recibió su brief con objetivo",
    saw.some((c) => c.includes("Objetivo: mirar el proyecto"))
  );
  check("respuesta final del Jefe llega al canal", reply.includes("CHIEF-OK"), reply.slice(0, 80));
  check("scaffold del proyecto creado por el Jefe", existsSync(join(projDir, "agents.md")));

  server.close();
  process.chdir(tmpdir());
  rmSync(base, { recursive: true, force: true });

  console.log(`\nSmoke E2E: ${passed} ok, ${failed} FAIL`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
