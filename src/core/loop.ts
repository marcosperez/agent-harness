/**
 * Bucle REPL (bucle externo + bucle interno de evaluación).
 * El bucle externo escucha peticiones (CLI/Telegram/API); el interno razona,
 * ejecuta herramientas/delegaciones y decide si itera o pide aclaración.
 */
import type { ChatMessage, Provider, Tool, ToolCall } from "../types.js";

export interface LoopResult {
  /** Respuesta final en texto para el usuario. */
  reply: string;
  /** Cantidad de iteraciones del bucle interno consumidas. */
  turns: number;
}

const MAX_TOOL_RESULTS = 24_000;

function truncate(text: string): string {
  return text.length > MAX_TOOL_RESULTS
    ? text.slice(0, MAX_TOOL_RESULTS) + "\n...[truncado]"
    : text;
}

/** Ejecuta una tool y devuelve el mensaje role="tool" correspondiente. */
export async function executeToolCall(
  call: ToolCall,
  tools: Tool[],
  ctx: { workingDir: string; projectId: string }
): Promise<ChatMessage> {
  const tool = tools.find((t) => t.name === call.name);
  if (!tool) {
    return {
      role: "tool",
      toolCallId: call.id,
      name: call.name,
      content: `Error: herramienta desconocida "${call.name}". Disponibles: ${tools.map((t) => t.name).join(", ")}`,
    };
  }
  try {
    const res = await tool.run(call.args, ctx);
    return { role: "tool", toolCallId: call.id, name: call.name, content: truncate(res.output) };
  } catch (err) {
    return {
      role: "tool",
      toolCallId: call.id,
      name: call.name,
      content: `Error ejecutando ${call.name}: ${String((err as Error).message)}`,
    };
  }
}

/**
 * Bucle interno: razona ↔ actúa hasta que el modelo responde sin tool-calls
 * o se agota el presupuesto de turnos.
 */
export async function agentLoop(opts: {
  provider: Provider;
  tools: Tool[];
  system: string;
  history: ChatMessage[];
  workingDir: string;
  projectId: string;
  maxTurns: number;
  /** Se llama con cada texto parcial del asistente (para UI en vivo). */
  onAssistantText?: (text: string) => void;
}): Promise<LoopResult> {
  const { provider, tools, system, workingDir, projectId, maxTurns } = opts;
  const messages: ChatMessage[] = [{ role: "system", content: system }, ...opts.history];
  let turns = 0;
  let lastText = "";

  while (turns < maxTurns) {
    turns += 1;
    const assistant = await provider.chat(messages, tools, 2048);

    if (assistant.content && assistant.content !== lastText) {
      lastText = assistant.content;
      opts.onAssistantText?.(assistant.content);
    }

    // Sin tool-calls => respuesta final.
    if (!assistant.toolCalls?.length) {
      messages.push(assistant);
      return { reply: assistant.content || "(sin respuesta)", turns };
    }

    messages.push(assistant);
    for (const call of assistant.toolCalls) {
      const result = await executeToolCall(call, tools, { workingDir, projectId });
      messages.push(result);
    }
  }

  return {
    reply: lastText || "Presupuesto de turnos agotado sin respuesta final.",
    turns,
  };
}
