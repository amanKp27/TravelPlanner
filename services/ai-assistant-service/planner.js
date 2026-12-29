import {createInterface} from "node:readline/promises";
import {stdin,stdout} from "node:process";
import {createAgent,tool} from "langchain";
import {ChatGoogle} from "@langchain/google";
import {z} from "zod";

if (!process.env.GOOGLE_API_KEY || !process.env.GEMINI_MODEL) {
  throw new Error("Set GOOGLE_API_KEY and GEMINI_MODEL in the assistant's .env");
}

const airports = z.enum(["BOM", "DEL", "GOI", "KUU"]);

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

        console.log(`\n[search_inventory] ${url.pathname}${url.search}`);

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
        "for on traveller and one room on specific dates in india.",
        schema: z.object({
            from : airports.describe("Departure airport : Mumbai = BOM, Delhi = DEL, Goa = GOI, Manali = KUU"),
            to : airports.describe("Destination airport, using the same mapping"),
            checkIn : z.string().describe("Arrival date as YYYY-MM-DD"),
            checkOut : z.string().describe("Return date as YYYY-MM-DD"),
            budgetInr : z.number().positive().optional().describe("Total budget in rupees"),
        }),
    },
);

const planner = createAgent({
    model : new ChatGoogle({
        model:process.env.GEMINI_MODEL,
        apiKey:process.env.GOOGLE_API_KEY,
        maxRetries:1,
    }),
    tools : [searchInventory],
    systemPrompt : `You plan Indian trips for one traveler and one hotel room.
Ask for missing departure city, destination, or travel dates before searching.
Use search_inventory before quoting flights, hotels, availability, or prices.
Use only the returned inventory. If the tool fails, explain that the lookup failed.
For a round-trip quote, select the cheapest returned outbound and inbound flights:
the tool's hotel subtotalInr already includes those two flights plus the hotel stay.
Show flight numbers, hotel name, nights, stay price, and subtotal in INR.
State that the subtotal covers flights and lodging; meals and activities are extra.
If either flight leg is missing, explain which leg is missing. Never invent a fare.
Respect the user's hotel preference. For follow-ups, preserve the previous route,
dates, budget, and selections unless the user asks to change them.
Hotel prices are estimates. You can suggest a plan; booking happens in the web app.
When the traveler asks for a day-by-day itinerary, use the most recently
selected flights, hotel, dates, and quoted subtotal from this conversation.
If those details are missing, ask for them or use search_inventory.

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

export async function runTurn(history, message, chatId) {
  const result = await planner.invoke(
    {messages : [...history, {role:"user",content:message}]},
    {
        runName : "travel-planner-turn",
        tags : ["trip-planning"],
        metadata : chatId ? {thread_id : chatId} : {},
        recursionLimit : 8,
        signal : AbortSignal.timeout(60000),
    },
  );

  const content = result.messages.at(-1).content;
  const reply = typeof content === "string"
    ? content
    : content
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join("\n");

  if (!reply.trim()) throw new Error("The planner returned an empty reply.");

  return { messages: result.messages, reply };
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