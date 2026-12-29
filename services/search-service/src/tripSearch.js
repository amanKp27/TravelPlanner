import {z} from "zod";
import prisma from "./db.js";

const DAY_MS = 86_400_000;

const cities = {
    BOM : "Mumbai",
    DEL : "Delhi",
    GOI : "Goa",
    KUU : "Manali",
};

const airport = z.enum(["BOM","DEL","GOI","KUU"]);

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

    function flightsOn(origin,destination,midnight){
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
        flightsOn(from,to,start),
        flightsOn(to,from,end),

        prisma.hotel.findMany({
            where:{
                city:{equals:cities[to],mode:"insensitive"},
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

    const hotelOptions = hotels.map((hotel) => {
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
        from,to,checkIn,checkOut,nights,outbound,inbound,hotelOptions,
    });
}