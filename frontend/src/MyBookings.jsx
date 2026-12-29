import { useState } from "react";
import PayButton from "./PayButton";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default function MyBookings({ gatewayUrl, token, formatPrice }) {
  const [bookings, setBookings] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadBookings() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(new URL("/bookings", gatewayUrl), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });

      if (response.status === 401) {
        setBookings(null);
        setError("Your session has expired. Sign in again to view your bookings.");
        return;
      }

      if (!response.ok) {
        throw new Error("Could not load bookings");
      }

      const data = await response.json();
      setBookings(data.bookings);
    } catch {
      setError("Could not load your latest bookings. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function updateBookingStatus(updatedBooking) {
    setBookings((current) =>
        current?.map((booking) =>
        booking.id === updatedBooking.id
            ? { ...booking, status: updatedBooking.status }
            : booking
        ) ?? null
    );
    }

  return (
    <section className="mb-6 rounded-xl border border-ink/15 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">My bookings</h2>
        <button
          type="button"
          onClick={loadBookings}
          disabled={loading}
          className="rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-60"
        >
          {loading ? "Loading…" : bookings === null ? "View my bookings" : "Refresh bookings"}
        </button>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}

      {bookings?.length === 0 && (
        <p className="mt-4 text-sm text-ink/70">You haven’t made any bookings yet.</p>
      )}

      {bookings?.length > 0 && (
        <ul className="mt-4 divide-y divide-ink/10">
          {bookings.map((booking) => (
            <li key={booking.id} className="py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">
                  {booking.itemName ||
                    (booking.itemType === "FLIGHT" ? "Flight reservation" : "Hotel reservation")}
                </h3>
                <span className="text-sm font-semibold">{booking.status}</span>
              </div>

              <p className="mt-1 text-sm">
                {formatPrice(booking.totalPriceInr)} total · Quantity {booking.quantity}
              </p>
              <p className="mt-1 text-sm text-ink/70">
                Booked {dateFormat.format(new Date(booking.createdAt))}
              </p>
              <p className="mt-1 break-all text-xs text-ink/60">
                Booking ID: {booking.id}
              </p>

              {booking.status === "PENDING" && (
                <PayButton
                    gatewayUrl={gatewayUrl}
                    token={token}
                    booking={booking}
                    onBookingChange={updateBookingStatus}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}