import { useState } from "react";
import PayButton from "./PayButton";

export default function ReserveButton({
  gatewayUrl,
  token,
  itemType,
  itemId,
  unavailable,
  formatPrice,
}) {
  const [booking, setBooking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  async function reserve() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch(new URL("/bookings", gatewayUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ itemType, itemId, quantity: 1 }),
        signal: AbortSignal.timeout(15000),
      });

      // A server failure can happen after inventory has been reserved.
      if (response.status >= 500) {
        throw new Error("Unknown booking outcome");
      }

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(
          response.status === 429
            ? "Too many requests. Wait a minute before trying again."
            : data.error || "Could not reserve this item.",
        );
        return;
      }

      const data = await response.json();
      setBooking(data.booking);
    } catch {
      // POST /bookings has no idempotency key. Retrying could reserve twice.
      setUncertain(true);
      setError("We couldn’t verify whether the reservation was created. Avoid submitting it again.");
    } finally {
      setBusy(false);
    }
  }

  if (booking) {
    return (
      <div role="status" className="mt-4 rounded-lg border border-pine/30 p-3">
        <p className="font-semibold">Booking status: {booking.status}</p>
        <p className="text-sm">Total: {formatPrice(booking.totalPriceInr)}</p>
        <p className="mt-1 break-all text-xs text-ink/70">
          Booking ID: {booking.id}
        </p>
        {booking.status === "PENDING" && (
            <PayButton
                gatewayUrl={gatewayUrl}
                token={token}
                booking={booking}
                onBookingChange={setBooking}
            />
        )}
      </div>
    );
  }

  const label = itemType === "FLIGHT" ? "Reserve 1 seat" : "Reserve 1 room";

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={reserve}
        disabled={!token || Boolean(unavailable) || busy || uncertain}
        className="rounded-lg bg-pine px-4 py-2 text-sm font-semibold text-white
                   disabled:cursor-not-allowed disabled:opacity-60"
      >
        {unavailable || (!token ? "Sign in to reserve" : busy ? "Reserving…" : label)}
      </button>

      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}