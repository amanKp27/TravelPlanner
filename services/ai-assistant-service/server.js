import express from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireAuth } from "./requireAuth.js";
import { runTurn } from "./planner.js";

const app = express();
app.use(express.json({ limit: "8kb" }));

const chats = new Map();
const idleMs = 30 * 60 * 1000;

setInterval(() => {
  for (const [id, chat] of chats) {
    if (!chat.busy && Date.now() - chat.lastUsed > idleMs) chats.delete(id);
  }
}, 60_000).unref();

const input = z.object({
  message: z.string().trim().min(1).max(2000),
  chatId: z.uuid().optional(),
});

app.post("/assistant/chat", requireAuth, async (req, res) => {
  const parsed = input.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid chat request." });
  }

  const { message, chatId } = parsed.data;
  const id = chatId ?? randomUUID();
  const chat = chatId
    ? chats.get(id)
    : { owner: req.user.id, history: [], turns: 0, busy: false, lastUsed: Date.now() };

  if (!chat || chat.owner !== req.user.id) {
    return res.status(404).json({ error: "Chat unavailable. Start a new chat." });
  }
  if (chat.busy) {
    return res.status(409).json({ error: "A reply is already in progress." });
  }
  if (chat.turns >= 12) {
    return res.status(409).json({ error: "Start a new chat after 12 turns." });
  }

  chat.busy = true;
  chats.set(id, chat);

  try {
    const turn = await runTurn(chat.history, message,id);
    chat.history = turn.messages;
    chat.turns++;
    return res.json({ chatId: id, reply: turn.reply });
  } catch {
    if (!chatId) chats.delete(id);
    return res.status(502).json({
      error: "The planner could not finish this reply. Try again.",
    });
  } finally {
    chat.busy = false;
    chat.lastUsed = Date.now();
  }
});

app.listen(process.env.PORT || 4005, () => {
  console.log("AI assistant listening on port", process.env.PORT || 4005);
});