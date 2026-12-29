import prisma from "../src/db.js";

const flights = [
  { airline: "IndiGo", flightNumber: "6E-204", origin: "DEL", destination: "GOI", destinationCity: "Goa", departureUtc: "06:00", arrivalUtc: "08:30", priceInr: 4200, seatsAvailable: 12 },
  { airline: "Air India", flightNumber: "AI-663", origin: "BOM", destination: "GOI", destinationCity: "Goa", departureUtc: "09:15", arrivalUtc: "10:35", priceInr: 3600, seatsAvailable: 8 },
  { airline: "SpiceJet", flightNumber: "SG-411", origin: "DEL", destination: "GOI", destinationCity: "Goa", departureUtc: "14:00", arrivalUtc: "16:20", priceInr: 3900, seatsAvailable: 20 },
  { airline: "IndiGo", flightNumber: "6E-512", origin: "DEL", destination: "KUU", destinationCity: "Manali", departureUtc: "07:30", arrivalUtc: "08:45", priceInr: 5200, seatsAvailable: 6 },
  { airline: "Air India", flightNumber: "AI-802", origin: "BOM", destination: "KUU", destinationCity: "Manali", departureUtc: "11:00", arrivalUtc: "13:10", priceInr: 6100, seatsAvailable: 4 },
];

// City names here, not airport codes -- see the note in the migration
// about flights (GOI) vs hotels (Goa) needing a mapping in 2.3.
const hotels = [
  { name: "Seaside Inn", city: "Goa", pricePerNightInr: 1800, roomsAvailable: 5, rating: 4.1 },
  { name: "Palm Grove Resort", city: "Goa", pricePerNightInr: 3200, roomsAvailable: 3, rating: 4.6 },
  { name: "Budget Stay", city: "Goa", pricePerNightInr: 900, roomsAvailable: 10, rating: 3.4 },
  { name: "Mountain View Lodge", city: "Manali", pricePerNightInr: 1500, roomsAvailable: 4, rating: 4.3 },
  { name: "Snow Valley Resort", city: "Manali", pricePerNightInr: 2800, roomsAvailable: 2, rating: 4.7 },
];

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

function indiaDateAfter(days, now) {
  return new Date(now + days * DAY_MS + IST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

async function main() {
  const now = Date.now();
  const checkIn = indiaDateAfter(7, now);
  const checkOut = indiaDateAfter(10, now);
  const originCities = { BOM: "Mumbai", DEL: "Delhi" };

  // Keep each template's UTC time of day and use the new demo travel dates.
  const datedFlights = flights.flatMap(({ departureUtc, arrivalUtc, ...flight }) => {
    const outbound = {
      ...flight,
      id: `demo-${flight.origin}-${flight.flightNumber}-${checkIn}`,
      departureTime: `${checkIn}T${departureUtc}:00Z`,
      arrivalTime: `${checkIn}T${arrivalUtc}:00Z`,
    };

    const inbound = {
      ...flight,
      id: `demo-${flight.destination}-${flight.flightNumber}-R-${checkOut}`,
      flightNumber: `${flight.flightNumber}R`,
      origin: flight.destination,
      destination: flight.origin,
      destinationCity: originCities[flight.origin],
      departureTime: `${checkOut}T${departureUtc}:00Z`,
      arrivalTime: `${checkOut}T${arrivalUtc}:00Z`,
      priceInr: flight.priceInr + 200,
    };

    return [outbound, inbound];
  });

  const addedFlights = await prisma.$transaction(async (tx) => {
    const inserted = await tx.flight.createMany({
      data: datedFlights,
      skipDuplicates: true,
    });

    for (const hotel of hotels) {
      // Existing hotels have generated IDs that saved bookings still reference.
      const existing = await tx.hotel.findFirst({
        where: { name: hotel.name, city: hotel.city },
        select: { id: true },
      });

      if (!existing) {
        await tx.hotel.createMany({
          data: [{
            ...hotel,
            id: `demo-${hotel.city}-${hotel.name}`.toLowerCase().replaceAll(" ", "-"),
          }],
          skipDuplicates: true,
        });
      }
    }
    return inserted.count;
  });

  console.log(`Added ${addedFlights} of ${datedFlights.length} scheduled flights.`);
  console.log(`Demo trip: Mumbai → Goa, ${checkIn} to ${checkOut}`);
  console.log(
    `http://localhost:4000/search/trip?from=BOM&to=GOI&checkIn=${checkIn}&checkOut=${checkOut}&budgetInr=30000`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
