import { useCallback, useEffect, useState } from "react";

export function useBookings(gatewayUrl, token, active = true) {
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(new URL("/bookings", gatewayUrl), {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (response.status === 401) throw new Error("Your session expired. Sign out and sign in again.");
        if (!response.ok) throw new Error("Could not load reservations.");
        const data = await response.json();
        if (!controller.signal.aborted) setBookings(data.bookings);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [gatewayUrl, token, revision, active]);
  const refresh=useCallback(()=>setRevision(n=>n+1),[]);
  return { bookings, loading, error, refresh };
}
