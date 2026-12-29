import { useState } from "react";

export default function AccountPanel({ gatewayUrl, session, onSessionChange }) {
  const [mode, setMode] = useState("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isSignup = mode === "signup";
  const action = isSignup ? "Create account" : "Sign in";

  async function handleSubmit(event) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const body = {
      email: form.get("email").trim(),
      password: form.get("password"),
    };

    setError("");
    setBusy(true);

    try {
      const response = await fetch(new URL(`/${mode}`, gatewayUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });

      if (response.status === 429) {
        setError("Too many attempts. Wait a minute and try again.");
        return;
      }

      if (response.status >= 500) {
        setError("The account service is unavailable. Please try again.");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Could not complete your request.");
        return;
      }

      onSessionChange({ token: data.token, user: data.user });
    } catch {
      setError("Could not reach the account service. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (session) {
    return (
      <section className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/15 p-4">
        <p>
          Signed in as <strong>{session.user.email}</strong>
        </p>
        <button
          type="button"
          className="font-semibold text-pine underline"
          onClick={() => {
            setError("");
            setMode("login");
            onSessionChange(null);
          }}
        >
          Sign out
        </button>
      </section>
    );
  }

  return (
    <section className="mb-6 rounded-xl border border-ink/15 p-5">
      <h2 className="mb-4 text-xl font-bold">{action}</h2>

      <form key={mode} onSubmit={handleSubmit}>
        <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
          <label className="grid flex-1 gap-1 text-sm font-semibold">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              className="rounded-lg border border-ink/30 bg-white px-3 py-2"
            />
          </label>

          <label className="grid flex-1 gap-1 text-sm font-semibold">
            Password
            <input
              name="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              minLength={isSignup ? 8 : 1}
              placeholder={isSignup ? "At least 8 characters" : undefined}
              required
              className="rounded-lg border border-ink/30 bg-white px-3 py-2"
            />
          </label>

          <button
            type="submit"
            className="rounded-lg bg-ink px-5 py-2 font-semibold text-paper disabled:opacity-60"
          >
            {busy ? "Please wait…" : action}
          </button>
        </fieldset>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>
      )}

      <button
        type="button"
        disabled={busy}
        className="mt-4 text-sm font-semibold text-pine underline"
        onClick={() => {
          setError("");
          setMode(isSignup ? "login" : "signup");
        }}
      >
        {isSignup ? "Already have an account? Sign in" : "Create an account"}
      </button>
    </section>
  );
}