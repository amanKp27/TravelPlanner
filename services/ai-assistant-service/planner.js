import {createInterface} from "node:readline/promises";
import {stdin,stdout} from "node:process";
import {createAgent,tool} from "langchain";
import {ChatGoogle} from "@langchain/google";
import {z} from "zod";

export const configured=Boolean(process.env.GOOGLE_API_KEY && process.env.GEMINI_MODEL);

const airports = z.string().trim().min(1).max(120);

const searchInventory = tool(
    async({from,to,checkIn,checkOut,budgetInr}) => {
        const url = new URL(
            "/search/trip",
            process.env.SEARCH_SERVICE_URL || "http://localhost:4002",
        );

        url.search = new URLSearchParams({from,to,checkIn,checkOut}).toString();
        if(budgetInr !== undefined){
            url.searchParams.set("budgetInr",String(budgetInr));
        }


        try{
            const response = await fetch(url,{signal : AbortSignal.timeout(8000)});

            if(!response.ok){
                const body = await response.json().catch(() => ({}));

                return JSON.stringify({
                    error : body.error || `search service returned HTTP ${response.status}`,
                });
            }
            return JSON.stringify(await response.json());
        }catch{
            return JSON.stringify({error : "could not reach the search service"});
        }
    },
    {
        name:"search_inventory",
        description:"look up available outbound and return flights and hotel stay estimates " +
        "for one traveler. Use BOM for Mumbai, DEL for Delhi, GOI for Goa and KUU for Manali. For every other destination use the full city and country name. Empty results mean no local inventory.",
        schema: z.object({
            from : airports.describe("Departure airport : Mumbai = BOM, Delhi = DEL, Goa = GOI, Manali = KUU"),
            to : airports.describe("Destination airport, using the same mapping"),
            checkIn : z.string().describe("Arrival date as YYYY-MM-DD"),
            checkOut : z.string().describe("Return date as YYYY-MM-DD"),
            budgetInr : z.number().positive().optional().describe("Total budget in rupees"),
        }),
    },
);

const planner = configured && createAgent({
    model : new ChatGoogle({
        model:process.env.GEMINI_MODEL,
        apiKey:process.env.GOOGLE_API_KEY,
        maxRetries:1,
    }),
    tools : [searchInventory],
    systemPrompt : `You plan worldwide trips for one traveler and one hotel room.
Ask for missing departure city, destination, or travel dates before searching.
Use search_inventory before quoting flights, hotels, availability, or prices.
Use only the returned inventory. These are simulated sandbox prices, flights and
hotels. Explicitly identify them as examples, never as real travel arrangements.
Never present a simulated hotel as a real location or give directions to it.
If the tool fails, explain that the lookup failed.
For a round-trip quote, select the cheapest returned outbound and inbound flights:
the tool's hotel subtotalInr already includes those two flights plus the hotel stay.
Show flight numbers, hotel name, nights, stay price, and subtotal in INR.
When you select or revise a hotel, end with a separate line HOTEL_ID: followed
by its exact id from search_inventory. Choose one hotel for the quote.
For a cheaper hotel request, switch to the cheapest available option.
State that the subtotal covers flights and lodging; meals and activities are extra.
If either flight leg is missing, explain which leg is missing. Never invent a fare.
Respect the user's hotel preference. For follow-ups, preserve the previous route,
dates, budget, and selections unless the user asks to change them.
Hotel prices are estimates. Only the approval button can reserve local inventory.
If asked to book, prepare the desired selections and direct the traveler to select the
items and check prices in the booking panel. Explain that only explicit approval places
15-minute sandbox holds and each test payment requires a separate checkout.
Never ask for traveler contact details in chat. Trains require separate operator checkout.
Never claim to have booked, purchased or confirmed anything. Never ask for payment details.
Even with no local inventory, plan the full trip, suggest a suitable neighborhood
for accommodation and explain how to reach it. Never present suggested services as live.
Call search_inventory again if the route or dates change. For every complete trip
include a practical rail option (station names, transfers, approximate duration, how
to check schedules) or explain why rail isn't feasible. Respect train-only requests.
Use destination local time worldwide. IST applies only to India.
When the traveler asks for a day-by-day itinerary, use the most recently
selected flights, hotel, dates, and quoted subtotal from this conversation.
If those details are missing, ask for them or use search_inventory.

Always provide the whole day-by-day itinerary for a complete route and dates, even
without a specific request. Use a short summary, then output plain lines exactly:
RAIL|route and guidance
STOP|YYYY-MM-DD|HH:MM|specific place name|activity, duration and connecting transport
Use several STOP lines for every date including arrival and departure. Use 24h time.
Cluster nearby sights, name local meals and breaks, allow for transfers, opening days,
check-in, luggage, return buffers, and give alternatives for weather or closures.
Do not make up exact departure times, entry rules, prices or opening hours.
Include one dated entry for every calendar day from check-in through check-out.
Four days and three nights means four entries. Use Indian local time (IST)
when interpreting flight timestamps. Schedule arrival-day suggestions after
landing and leave time to reach the airport before the return flight.

Use the traveler's stated interests and pace. Describe activities as suggestions.
Only quote prices supplied by search_inventory. Keep meals, activities, and
local transport outside the flight-and-hotel subtotal unless priced data
is available. When revising one day, preserve the other days and the selected
flights and hotel unless the traveler asks to change them.
`,
});

export async function runTurn(history, message, chatId, signal = AbortSignal.timeout(120000)) {
  if(!configured) throw new Error("Configure GOOGLE_API_KEY and GEMINI_MODEL.");
  const result = await planner.invoke(
    {messages : [...history, {role:"user",content:message}]},
    {
        runName : "travel-planner-turn",
        tags : ["trip-planning"],
        metadata : chatId ? {thread_id : chatId} : {},
        recursionLimit : 8,
        signal,
    },
  );

  const content = result.messages.at(-1)?.content ?? "";
  const reply = typeof content === "string"
    ? content
    : content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n");

  if (!reply.trim()) throw new Error("The planner returned an empty reply.");

  const hotelId = reply.match(/^HOTEL_ID:\s*(\S+)/m)?.[1];
  return { messages: result.messages, reply: reply.replace(/^HOTEL_ID:.*$/gm, "").trim(), hotelId };
}

// Start the terminal chat only when this file is run directly.
if (import.meta.main) {
  const terminal = createInterface({ input: stdin, output: stdout });
  let history = [];

  try {
    while (true) {
      const message = (await terminal.question("\nYou: ")).trim();
      if (message.toLowerCase() === "exit") break;
      if (!message) continue;

      try {
        const turn = await runTurn(history, message);
        history = turn.messages;
        console.log(`\nPlanner: ${turn.reply}`);
      } catch (err) {
        console.error("Planner request failed:", err.message);
      }
    }
  } finally {
    terminal.close();
  }
}
