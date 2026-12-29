import {useState} from "react";
import AccountPanel from "./AccountPanel";
import ReserveButton from "./ReserveButton";
import MyBookings from "./MyBookings";
import TripChat from "./TripChat";

const GATEWAY_URL = import.meta.env.VITE_GATEWAY_URL || "http://localhost:4000";

const departureInIndia = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

const rupees = new Intl.NumberFormat("en-IN",{
  style : "currency",
  currency:"INR",
  maximumFractionDigits:0,
});

function ResultSection({title,count,emptyMessage,children}){
  return(
    <section>
      <div className="mb-3 flex items-baseline gap-2 border-b border-ink/15 pb-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <span className="text-sm text-ink/60">({count})</span>
      </div>

      {count>0 ? (
        <ul className="space-y-3">{children}</ul>
      ) : (
        <p className="text-sm text-ink/70">{emptyMessage}</p>
      )}
    </section>
  );
}

export default function App() {
  const [destination, setDestination] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [session, setSession] = useState(null);

  async function handleSearch(event) {
    event.preventDefault();

    const city = destination.trim();
    const filters = new FormData(event.currentTarget);
    setResults(null);
    setError("");

    if (!city) {
      setError("Enter a destination city.");
      return;
    }

    setLoading(true);

    try {
      const url = new URL("/search", GATEWAY_URL);
      url.searchParams.set("destination", city);
      for (const field of ["maxFlightPrice", "maxHotelPrice"]) {
        const value = filters.get(field);
        if (value) url.searchParams.set(field, value);
      }

      const response = await fetch(url, {
        signal: AbortSignal.timeout(10000),
      });

      if (response.status === 429) {
        setError("Too many searches. Wait a moment and try again.");
        return;
      }

      if (!response.ok) {
        throw new Error("Search request failed");
      }

      const data = await response.json();
      setResults(data);
    } catch {
      setError("Search is unavailable right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-paper px-5 py-12 text-ink sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8">
          <p className="mb-2 font-mono text-sm text-pine">Travel Planner</p>
          <h1 className="text-3xl font-bold sm:text-5xl">
            Find flights and hotels
          </h1>
        </header>

        <AccountPanel 
          gatewayUrl={GATEWAY_URL}
          session={session}
          onSessionChange={setSession}
        />

        {session && (
          <TripChat 
            key={session.user.id}
            gatewayUrl={GATEWAY_URL}
            token={session.token}
          />
        )}

        {session && (
          <MyBookings
            key={session.user.id}
            gatewayUrl={GATEWAY_URL}
            token={session.token}
            formatPrice={rupees.format}
          />
        )}

        <form
          onSubmit={handleSearch}
          className="rounded-2xl bg-ink p-5 text-paper sm:p-6"
        >
          <label htmlFor="destination" className="mb-2 block font-semibold">
            Destination city
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="destination"
              name="destination"
              type="search"
              placeholder="e.g. Goa or Manali"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              required
              className="min-w-0 flex-1 rounded-lg bg-paper px-4 py-3 text-ink
                         placeholder:text-ink/50 focus:outline-2 focus:outline-marigold"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-marigold px-6 py-3 font-bold text-ink
                         hover:brightness-95 disabled:opacity-60"
            >
              {loading ? "Searching…" : "Search"}
            </button>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {[
              ["maxFlightPrice", "Max flight fare (₹)"],
              ["maxHotelPrice", "Max hotel price per night (₹)"],
            ].map(([name, label]) => (
              <label key={name} className="grid gap-1 text-sm font-semibold">
                {label}
                <input name={name} type="number" min="0.01" step="0.01" placeholder="Any price"
                  className="min-w-0 rounded-lg bg-paper px-3 py-2 text-ink placeholder:text-ink/50" />
              </label>
            ))}
          </div>
        </form>

        {error && (
          <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-red-800">
            {error}
          </p>
        )}

        <p role="status" className="my-6 text-sm text-ink/70">
          {loading && "Looking for flights and hotels…"}
          {results &&
            `Found ${results.flights.length} flights and ${results.hotels.length} hotels for ${results.destination}.`}
          {results?.searchMode === "exact" && " Fuzzy search is offline. Use the exact city name."}
        </p>

        {results && (
          <div className="grid gap-8 sm:grid-cols-2">
            <ResultSection
              title="Flights"
              count={results.flights.length}
              emptyMessage={`No flights found for ${results.destination}.`}
            >
              {results.flights.map((flight) => (
                <li key={flight.id} className="rounded-xl border border-ink/15 p-4">
                  <h3 className="font-semibold">
                    {flight.airline} · {flight.flightNumber}
                  </h3>
                  <p className="mt-1 text-sm text-ink/70">
                    {flight.origin} → {flight.destination}
                  </p>
                  <p className="text-sm text-ink/70">
                    Departs <time dateTime={flight.departureTime}>{departureInIndia.format(new Date(flight.departureTime))} IST</time>
                  </p>
                  <p className="mt-3 font-semibold">
                    {rupees.format(flight.priceInr)}
                  </p>
                  <ReserveButton 
                    key={session?.user.id ?? "guest"}
                    gatewayUrl={GATEWAY_URL}
                    token={session?.token}
                    itemType="FLIGHT"
                    itemId={flight.id}
                    unavailable={
                      new Date(flight.departureTime).getTime() <= Date.now()
                        ? "Flight has departed"
                        : flight.seatsAvailable<1
                          ? "Sold out"
                          : ""
                    }
                    formatPrice={rupees.format}
                  />
                </li>
              ))}
            </ResultSection>

            <ResultSection
              title="Hotels"
              count={results.hotels.length}
              emptyMessage={`No hotels found for ${results.destination}.`}
            >
              {results.hotels.map((hotel) => (
                <li key={hotel.id} className="rounded-xl border border-ink/15 p-4">
                  <h3 className="font-semibold">{hotel.name}</h3>
                  <p className="mt-1 text-sm text-ink/70">{hotel.city}</p>
                  <p className="mt-3">
                    <strong>{rupees.format(hotel.pricePerNightInr)}</strong>
                    <span className="text-sm text-ink/70"> / night</span>
                  </p>
                  <ReserveButton
                    key={session?.user.id ?? "guest"}
                    gatewayUrl={GATEWAY_URL}
                    token={session?.token}
                    itemType="HOTEL"
                    itemId={hotel.id}
                    unavailable={hotel.roomsAvailable < 1 ? "Sold out" : ""}
                    formatPrice={rupees.format}
                  />
                </li>
              ))}
            </ResultSection>
          </div>
        )}
      </div>
    </main>
  );
}
