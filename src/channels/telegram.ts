/**
 * Canal Telegram: long-polling oficial (getUpdates) sobre la Bot API.
 * Sin dependencias: fetch nativo. Solo acepta el chat_id autorizado.
 */
import { handleChiefTurn } from "../core/chief.js";
import { config } from "../config.js";

const API = "https://api.telegram.org";
let offset = 0;

interface TgUpdate {
  update_id: number;
  message?: { chat: { id: number }; text?: string };
}

async function tgCall(method: string, body?: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${API}/bot${config.telegramToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? "error desconocido"}`);
  return data.result;
}

async function send(chatId: number, text: string): Promise<void> {
  // Telegram: 4096 chars máx por mensaje.
  for (let i = 0; i < text.length; i += 4000) {
    await tgCall("sendMessage", {
      chat_id: chatId,
      text: text.slice(i, i + 4000),
      parse_mode: "HTML",
    }).catch(() =>
      tgCall("sendMessage", { chat_id: chatId, text: text.slice(i, i + 4000) })
    );
  }
}

export async function startTelegram(): Promise<void> {
  if (!config.telegramToken || !config.telegramChatId) {
    console.error("Telegram sin HARNESS_TELEGRAM_TOKEN / HARNESS_TELEGRAM_CHAT_ID — no arranca.");
    process.exit(1);
  }

  const me = await tgCall("getMe");
  console.log(`Telegram bot listo: @${me.username} (chat autorizado ${config.telegramChatId})`);

  for (;;) {
    try {
      const updates = (await tgCall("getUpdates", {
        offset,
        timeout: 25,
        allowed_updates: ["message"],
      })) as TgUpdate[];

      for (const u of updates) {
        offset = u.update_id + 1;
        const msg = u.message;
        if (!msg?.text) continue;
        if (String(msg.chat.id) !== config.telegramChatId) continue; // chat único autorizado

        try {
          const reply = await handleChiefTurn(msg.text);
          await send(msg.chat.id, reply);
        } catch (err) {
          await send(msg.chat.id, `Error: ${String((err as Error).message)}`);
        }
      }
    } catch (err) {
      console.error(`[telegram] ${String((err as Error).message)}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}
