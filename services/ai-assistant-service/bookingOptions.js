import { z } from "zod";

export function selectTrip(items, previous, turn, message) {
  if (!items) return null;
  const hotels = items.hotelOptions;
  const cheapest = hotels[0];
  const named = text => hotels.filter(h => text.toLowerCase().includes(h.name.toLowerCase()));
  const requested = named(message);
  const mentioned = named(turn.reply);
  const sameTrip = previous && ["from","to","checkIn","checkOut"].every(key => previous[key] === items[key]);
  const prior = sameTrip && hotels.find(h => h.id === previous.hotelId);
  const selected = hotels.find(h => h.id === turn.hotelId)
    ?? (requested.length === 1 ? requested[0] : null)
    ?? (/\bcheaper|cheapest\b/i.test(message) ? cheapest : null)
    ?? (mentioned.length === 1 ? mentioned[0] : null)
    ?? (prior || cheapest);
  return {
    from: items.from, to: items.to, checkIn: items.checkIn, checkOut: items.checkOut,
    hotelId: selected?.id, outboundId: items.outbound[0]?.id, inboundId: items.inbound[0]?.id,
  };
}

const flight = z.object({
  id: z.string().min(1), flightNumber: z.string(), origin: z.string(), destination: z.string(),
  departureTime: z.iso.datetime(), arrivalTime: z.iso.datetime(), priceInr: z.number().nonnegative(),
});
const inventory = z.object({
  from: z.string(), to: z.string(), checkIn: z.iso.date(), checkOut: z.iso.date(),
  outbound: z.array(flight), inbound: z.array(flight),
  hotelOptions: z.array(z.object({
    id: z.string().min(1), name: z.string(), pricePerNightInr: z.number().nonnegative(),
  })),
});

export function latestBookingOptions(messages) {
  const lookup = messages.findLast(m => m.type === "tool" && m.name === "search_inventory");
  if (typeof lookup?.content !== "string") return null;
  try {
    const result = inventory.safeParse(JSON.parse(lookup.content));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
