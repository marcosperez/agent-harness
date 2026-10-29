/**
 * Providers LLM. Interfaz abstracta Provider (types.ts).
 * - OpenAICompatProvider: Ollama / vLLM / OpenAI / cualquier /v1/chat/completions.
 * - AnthropicProvider: API de mensajes de Anthropic.
 * Cambiar de modelo = cambiar env vars. La lógica del arnés no se toca.
 */
import type { ChatMessage, Provider, Tool, ToolCall } from "../types.js";
import { config } from "../config.js";

// ---------- utilidades compartidas ----------

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number
  ) {
    super(message);
  }
}

interface ChatOptions {
  messages: ChatMessage[];
  tools: Tool[];
  maxTokens: number;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Cuando config.noThink: apagar razonamiento explícito si el server lo soporta. */
  noThink: boolean;
}

function mapToolResult(msg: ChatMessage): Record<string, unknown> {
  // OpenAI usa role=tool con tool_call_id; algunos servers aceptan el formato user.
  return {
    role: "tool",
    tool_call_id: msg.toolCallId ?? msg.name ?? "tool",
    content: msg.content,
  };
}

async function postChatCompletions(opts: ChatOptions): Promise<ChatMessage> {
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages.map((m) => {
      if (m.role === "tool") return mapToolResult(m);
      if (m.role === "assistant" && m.toolCalls?.length) {
        return {
          role: "assistant",
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          })),
        };
      }
      return { role: m.role, content: m.content };
    }),
    tools: opts.tools.length
      ? opts.tools.map((t) => ({
          type: "function",
          function: { name: t.name, description: t.description, parameters: t.parameters },
        }))
      : undefined,
    max_tokens: opts.maxTokens,
  };

  if (opts.noThink) {
    // 1) API nativa de Ollama para chat completions: think:false.
    body.think = false;
    // 2) Fallback genérico vLLM/dservidores qwen: sufijo soft-switch /no_think
    //    en el último mensaje user (si el server no soporta think:false).
    const lastUser = opts.messages.filter((m) => m.role === "user").pop();
    const idx = opts.messages.lastIndexOf(lastUser ?? ({} as ChatMessage));
    if (lastUser && idx >= 0) {
      (body.messages as Record<string, unknown>[])[idx].content =
        `${lastUser.content}\n/no_think`.trim();
    }
  }

  const res = await fetch(`${opts.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ProviderError(`HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
  };

  const msg = data.choices?.[0]?.message ?? {};
  const rawCalls = (msg.tool_calls ?? []) as Array<{
    id?: string;
    function?: { name?: string; arguments?: string };
  }>;
  const toolCalls: ToolCall[] = rawCalls.map((tc, i) => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(tc.function?.arguments || "{}") as Record<string, unknown>;
    } catch {
      args = { _raw: tc.function?.arguments };
    }
    return { id: tc.id || `call_${i}`, name: tc.function?.name ?? "unknown", args };
  });

  return {
    role: "assistant",
    content: msg.content ?? "",
    toolCalls: toolCalls.length ? toolCalls : undefined,
  };
}

// ---------- Provider OpenAI-compatible ----------

export class OpenAICompatProvider implements Provider {
  readonly name: string;

  constructor(opts: { name: string; baseUrl: string; apiKey: string; model: string }) {
    this.name = opts.name;
    this.opts = opts;
  }

  private opts: { baseUrl: string; apiKey: string; model: string };

  async chat(messages: ChatMessage[], tools: Tool[], maxTokens: number): Promise<ChatMessage> {
    return await postChatCompletions({
      messages,
      tools,
      maxTokens,
      baseUrl: this.opts.baseUrl,
      apiKey: this.opts.apiKey,
      model: this.opts.model,
      noThink: config.noThink,
    });
  }
}

// ---------- Provider Anthropic ----------

export class AnthropicProvider implements Provider {
  readonly name = "anthropic";

  async chat(messages: ChatMessage[], tools: Tool[], maxTokens: number): Promise<ChatMessage> {
    const system = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");

    const rest = messages
      .filter((m) => m.role !== "system")
      .map((m): Record<string, unknown> => {
        if (m.role === "tool") {
          return {
            role: "user",
            content: [
              {
                type: "tool_result",
                tool_use_id: m.toolCallId ?? "",
                content: m.content,
              },
            ],
          };
        }
        if (m.role === "assistant" && m.toolCalls?.length) {
          const blocks: unknown[] = [];
          if (m.content) blocks.push({ type: "text", text: m.content });
          blocks.push(
            ...m.toolCalls.map((tc) => ({
              type: "tool_use",
              id: tc.id,
              name: tc.name,
              input: tc.args,
            }))
          );
          return { role: "assistant", content: blocks };
        }
        return { role: m.role, content: m.content };
      });

    const res = await fetch(`${config.baseUrl}/v1/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: config.model,
        system,
        max_tokens: maxTokens,
        messages: rest,
        tools: tools.length
          ? tools.map((t) => ({
              name: t.name,
              description: t.description,
              input_schema: t.parameters,
            }))
          : undefined,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ProviderError(`HTTP ${res.status}: ${text.slice(0, 300)}`, res.status);
    }

    const data = (await res.json()) as {
      content?: Array<{
        type: string;
        text?: string;
        id?: string;
        name?: string;
        input?: Record<string, unknown>;
      }>;
    };

    let text = "";
    const calls: ToolCall[] = [];
    for (const block of data.content ?? []) {
      if (block.type === "text") text += block.text ?? "";
      if (block.type === "tool_use" && block.name) {
        calls.push({
          id: block.id ?? `call_${calls.length}`,
          name: block.name,
          args: block.input ?? {},
        });
      }
    }
    return { role: "assistant", content: text, toolCalls: calls.length ? calls : undefined };
  }
}

// ---------- Fábrica ----------

export function createProvider(): Provider {
  switch (config.provider) {
    case "anthropic":
      return new AnthropicProvider();
    case "openai":
    case "ollama":
    case "vllm":
      return new OpenAICompatProvider({
        name: config.provider,
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.model,
      });
    default:
      throw new Error(`provider desconocido: ${config.provider}`);
  }
}
