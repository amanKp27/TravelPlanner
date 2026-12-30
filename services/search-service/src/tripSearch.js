import {z} from "zod";
import { availableHotels } from "../../shared/stays.mjs";
import prisma from "./db.js";
import { resolvePlace, ensureRoute, ensureStays } from "./catalog.js";

const DAY_MS = 86_400_000;

const airport = z.string().trim().min(1).max(120);

const tripQuery = z.object({
    from:airport,
    to:airport,
    checkIn:z.iso.date(),
    checkOut:z.iso.date(),
    budgetInr:z.coerce.number().positive().optional(),
});

export async function searchTrip(req,res) {
    const parsed = tripQuery.safeParse(req.query);

    if(!parsed.success){
        return res.status(400).json({error : parsed.error.issues[0].message});
    }

    const { from,to,checkIn,checkOut,budgetInr } = parsed.data;

    const start = Date.parse(`${checkIn}T00:00:00+05:30`);
    const end = Date.parse(`${checkOut}T00:00:00+05:30`);
    const now = Date.now();

    if(from===to || end<=start || start+DAY_MS<=now){
        return res.status(400).json({
            error:"choose different airports,a current or future check-in , and a later check-out",
        });
    }

    const [source, target] = await Promise.all([resolvePlace(from), resolvePlace(to)]);
    if (source && target && source.city === target.city) {
        return res.status(400).json({ error: "Choose two different cities." });
    }
    await Promise.all([
        ensureRoute(source, target, checkIn),
        ensureRoute(target, source, checkOut),
        ensureStays(target),
    ]);

    function flightsOn(origin,destination,midnight){
        if (!origin || !destination || origin === destination) return [];
        return prisma.flight.findMany({
            where:{
                origin,
                destination,
                seatsAvailable:{gt:0},
                departureTime:{
                    gte:new Date(Math.max(midnight,now)),
                    lt : new Date(midnight+DAY_MS),
                },
            },
            orderBy:[{priceInr:"asc"},{id:"asc"}],
        });
    }

    const [outbound,inbound,hotels] = await Promise.all([
        flightsOn(source?.code,target?.code,start),
        flightsOn(target?.code,source?.code,end),

        prisma.hotel.findMany({
            where:{
                city:{equals:target?.city ?? to,mode:"insensitive"},
                roomsAvailable:{gt:0},
            },
            orderBy:[{pricePerNightInr:"asc"},{id:"asc"}],
        }),
    ]);

    const nights = (end-start)/DAY_MS;
    const flightTotal = 
        outbound.length>0 && inbound.length>0
            ? outbound[0].priceInr + inbound[0].priceInr
            : null;

    const datedHotels = await availableHotels(prisma, hotels, checkIn, checkOut);
    const hotelOptions = datedHotels.filter(h => h.roomsAvailable > 0).map((hotel) => {
        const stayInr = hotel.pricePerNightInr*nights;
        const subtotalInr = flightTotal === null ? null : flightTotal + stayInr;

        return {
            id: hotel.id,
            name: hotel.name,
            pricePerNightInr: hotel.pricePerNightInr,
            stayInr,
            subtotalInr,
            withinBudget:
                subtotalInr === null || budgetInr === undefined
                ? null
                : subtotalInr <= budgetInr,
        };
    });

    return res.json({
        from,to,checkIn,checkOut,nights,outbound,inbound,hotelOptions, sandbox: true,
    });
}
