import { prisma } from "./db.js";
import { availableHotels, stayNights, todayInIndia } from "../../shared/stays.mjs";

export function reserve(userId, input, { quoteOnly = false } = {}) {
  return prisma.$transaction(tx => reserveItem(tx, userId, input, quoteOnly), { isolationLevel: "ReadCommitted" });
}

export async function reserveItinerary(userId, items, group) {
  try {
    return await prisma.$transaction(async tx => {
      if (group) {
        const {tripId,travelerName,travelerEmail}=group;
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${userId}),hashtext(${tripId}))`;
        const prior=await tx.booking.findMany({where:{userId,tripId}});
        if (prior.length) {
          const same=prior.length===items.length && items.every(i=>prior.some(b=>
            b.requestId===i.requestId && b.tripLeg===i.tripLeg && b.itemType===i.itemType && b.itemId===i.itemId &&
            b.travelerName===travelerName && b.travelerEmail===travelerEmail && b.totalPriceInr===i.expectedTotalInr &&
            b.checkIn?.toISOString().slice(0,10)===i.checkIn && b.checkOut?.toISOString().slice(0,10)===i.checkOut));
          return same ? {status:200,bookings:prior} : {status:409,error:"This trip reference already belongs to another selection."};
        }
      }
      const bookings = [];
      for (const item of items.toSorted((a,b) => a.itemId.localeCompare(b.itemId))) {
        const result = await reserveItem(tx, userId, item, false, true,group);
        if (result.error) throw Object.assign(new Error(result.error), { failure: result });
        bookings.push(result.booking);
      }
      return { status: 200, bookings };
    }, { isolationLevel: "ReadCommitted", timeout: 15000 });
  } catch (error) {
    if (error.failure) return error.failure;
    throw error;
  }
}

async function reserveItem(tx, userId, input, quoteOnly, guardDuplicate = false,group) {
  const { itemType, itemId, quantity, checkIn, checkOut, requestId, expectedTotalInr } = input;
    if (requestId && !quoteOnly) {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${userId}), hashtext(${requestId}))`;
      const existing = await tx.booking.findUnique({ where: { userId_requestId: { userId, requestId } } });
      if (existing) {
        if (group) return {status:409,error:"This reservation reference is already in use."};
        const same = existing.itemType === itemType && existing.itemId === itemId && existing.quantity === quantity
          && existing.checkIn?.toISOString().slice(0,10) === checkIn && existing.checkOut?.toISOString().slice(0,10) === checkOut;
        return same ? { status: 200, booking: existing } : { status: 409, error: "This reservation reference is already in use." };
      }
    }
    let unitPriceInr;
    let units = quantity;
    if (itemType === "HOTEL") {
      if (!checkIn || !checkOut || checkIn < todayInIndia() || checkOut <= checkIn)
        return { status: 400, error: "Choose a current or future check-in and a later check-out." };
      const hotels = await tx.$queryRaw`SELECT id, "roomsAvailable", "pricePerNightInr" FROM search.hotels WHERE id = ${itemId} FOR UPDATE`;
      if (!hotels.length) return { status: 404, error: "Hotel not found." };
      const [hotel] = await availableHotels(tx, hotels, checkIn, checkOut);
      if (hotel.roomsAvailable < quantity) return { status: 409, error: "The room is unavailable for part of this stay." };
      unitPriceInr = hotel.pricePerNightInr;
      units *= stayNights(checkIn, checkOut);
    } else {
      const [flight] = await tx.$queryRaw`SELECT "seatsAvailable", "priceInr", "departureTime" FROM search.flights WHERE id = ${itemId} FOR UPDATE`;
      if (!flight) return { status: 404, error: "Flight not found." };
      if (flight.departureTime <= new Date()) return { status: 409, error: "flight has departed" };
      if (flight.seatsAvailable < quantity) return { status: 409, error: "Not enough seats available." };
      unitPriceInr = flight.priceInr;
    }
    if (guardDuplicate) {
      const existing = await tx.booking.findFirst({ where: {
        userId, itemType, itemId, status: { in: ["PENDING", "CONFIRMED"] },
        checkIn: checkIn ? new Date(checkIn) : null, checkOut: checkOut ? new Date(checkOut) : null,
      } });
      if (existing) return { status: 409, error: "An item is already reserved. Refresh My Trips before continuing." };
    }
    const totalPriceInr = Math.round(unitPriceInr * units * 100) / 100;
    if (quoteOnly) return { status: 200, quote: { unitPriceInr, totalPriceInr } };
    if (expectedTotalInr !== undefined && totalPriceInr !== expectedTotalInr)
      return { status: 409, error: "The price changed. Search again to review the current price." };
    if (itemType === "FLIGHT")
      await tx.$executeRaw`UPDATE search.flights SET "seatsAvailable" = "seatsAvailable" - ${quantity}, version = version + 1 WHERE id = ${itemId}`;
    const booking = await tx.booking.create({ data: { userId, itemType, itemId, quantity, unitPriceInr, totalPriceInr, requestId,
      ...(group && {...group,tripLeg:input.tripLeg}),
      holdUntil: new Date(Date.now() + 15 * 60_000),
      checkIn: checkIn && new Date(checkIn), checkOut: checkOut && new Date(checkOut) } });
    return { status: 201, booking };
}
