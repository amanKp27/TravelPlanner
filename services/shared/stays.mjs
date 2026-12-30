export const dayMs = 86400000;

export function todayInIndia() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
}

export function stayNights(start, end) {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

// Each arrival adds rooms and each checkout releases them on that same date.
// Group events on a date before taking the peak for the requested interval.
export async function availableHotels(db, hotels, start, end) {
  if (!hotels.length) return [];
  const ids = JSON.stringify(hotels.map(h => h.id));
  const peaks = await db.$queryRaw`
    WITH stays AS (
      SELECT "itemId", quantity, greatest("checkIn", ${start}::date) AS arrival, "checkOut" AS departure
      FROM booking.bookings
      WHERE "itemId" IN (SELECT jsonb_array_elements_text(${ids}::jsonb)) AND "itemType" = 'HOTEL'
        AND status IN ('PENDING','CONFIRMED') AND "checkIn" < ${end}::date AND "checkOut" > ${start}::date
    ), edges AS (
      SELECT "itemId", arrival AS day, quantity AS delta FROM stays
      UNION ALL SELECT "itemId", departure, -quantity FROM stays
    ), occupancy AS (
      SELECT "itemId", sum(sum(delta)) OVER (PARTITION BY "itemId" ORDER BY day) AS used
      FROM edges GROUP BY "itemId", day
    )
    SELECT "itemId", max(used)::integer AS peak FROM occupancy GROUP BY "itemId"`;
  const used = new Map(peaks.map(row => [row.itemId, row.peak]));
  return hotels.map(h => ({ ...h, roomsAvailable: Math.max(0, h.roomsAvailable - (used.get(h.id) || 0)) }));
}
