import { useState } from "react";

export default function TripChat({ gatewayUrl, token }) {
  const [chatId, setChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function newChat() {
    setChatId(null);
    setMessages([]);
    setDraft("");
    setError("");
  }

  async function send(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(new URL("/assistant/chat", gatewayUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message, ...(chatId ? { chatId } : {}) }),
        signal: AbortSignal.timeout(75000),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Chat request failed (${response.status}).`);
      }

      setChatId(data.chatId);
      setMessages((previous) => [
        ...previous,
        { author: "You", text: message },
        { author: "Planner", text: data.reply },
      ]);
      setDraft("");
    } catch (err) {
      setError(err.message || "Could not reach the planner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-ink/15 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Plan a trip</h2>
        {chatId && (
          <button type="button" onClick={newChat} disabled={busy}
            className="text-sm font-semibold text-pine underline">
            New chat
          </button>
        )}
      </div>

      <div aria-live="polite" className="space-y-3">
        {messages.map((entry, index) => (
          <div key={index} className="mt-3">
            <strong className="text-sm">{entry.author}</strong>
            <p className="whitespace-pre-wrap">{entry.text}</p>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="mt-4 grid gap-2">
        <label htmlFor="trip-message" className="text-sm font-semibold">
          Your trip request
        </label>
        <textarea
          id="trip-message"
          rows={2}
          maxLength={2000}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Plan a four-day trip to Goa under ₹30,000"
          className="rounded-lg border border-ink/30 bg-white px-3 py-2"
        />
        <button type="submit" disabled={busy || !draft.trim()}
          className="justify-self-start rounded-lg bg-pine px-4 py-2 text-white disabled:opacity-60">
          {busy ? "Planning…" : "Send"}
        </button>
      </form>

      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </section>
  );
}