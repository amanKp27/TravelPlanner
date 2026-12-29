import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { evaluate } from "langsmith/evaluation";
import { runTurn } from "./planner.js";

const file = new URL("./goa-eval-inventory.json", import.meta.url);
const inventory = JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));

let successfulLookups = 0;

const fixture = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const matches = ["from", "to", "checkIn", "checkOut"].every(
    (key) => url.searchParams.get(key) === inventory[key],
  );

  res.setHeader("Content-Type", "application/json");

  if (url.pathname !== "/search/trip" || !matches) {
    res.writeHead(404);
    return res.end(JSON.stringify({ error: "No inventory for this test itinerary" }));
  }

  successfulLookups++;
  res.end(JSON.stringify(inventory));
});

// Ask for a structured quote in this evaluation so the checks can compare
// exact fields. The regular browser chat keeps its usual response format.
const quoteFormat = `
For this test, reply with one JSON object containing:
hotel (name), outbound (flight number), inbound (flight number),
totalInr (number), and savingInr (number, zero for the first quote).
`;

function readQuote(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

async function runScenario(inputs) {
  const thread = randomUUID();
  const before = successfulLookups;

  const first = await runTurn([], `${inputs.first}\n${quoteFormat}`, thread);
  const searchedBeforeFirstQuote = successfulLookups > before;

  // Passing first.messages exercises the same follow-up behavior as server.js.
  const second = await runTurn(first.messages, `${inputs.second}\n${quoteFormat}`, thread);

  const third = await runTurn(
    second.messages,
    `use cheaper option. Plan my four days in Goa at a relaxed pace.
    i like beaches and local food. keep my selected hotel and flights.
    for this test, return one JSOn object with :
    hotel,outbound,inbound,totalInr,and days.
    each entry in days must contain date (YYYY-MM-DD) and plan (text).
    `,
    thread,
  );

  return {
    searchedBeforeFirstQuote,
    first: readQuote(first.reply),
    second: readQuote(second.reply),
    firstReply: first.reply,
    secondReply: second.reply,
    itinerary:readQuote(third.reply),
    itineraryReply:third.reply,
  };
}

function gradeTrip({ run,outputs, referenceOutputs: expected }) {
  if(run.error || !outputs) return [];
  
  const first = outputs?.first;
  const second = outputs?.second;
  const itinerary = outputs?.itinerary;
  const days = Array.isArray(itinerary?.days) ? itinerary.days : [];
  const expectedDates = ["2026-12-15","2026-12-16","2026-12-17","2026-12-18"];

  return [
    {
      key: "used_inventory",
      score: Number(outputs?.searchedBeforeFirstQuote === true),
    },
    {
      key: "initial_quote_correct",
      score: Number(
        first?.hotel === expected.firstHotel &&
        first?.totalInr === expected.firstTotal
      ),
    },
    {
      key: "preserved_flights",
      score: Number(
        first?.outbound === expected.outbound &&
        first?.inbound === expected.inbound &&
        second?.outbound === expected.outbound &&
        second?.inbound === expected.inbound
      ),
    },
    {
      key: "hotel_revision_correct",
      score: Number(
        second?.hotel === expected.secondHotel &&
        second?.totalInr === expected.secondTotal &&
        second?.savingInr === expected.saving
      ),
    },
    {
        key:"itinerary_covers_each_day",
        score:Number(
            days.length===expectedDates.length &&
            days.every((day,index) => 
                day?.date === expectedDates[index] &&
                typeof day.plan === "string" &&
                day.plan.trim().length>0
            )
        ),
    },
    {
        key: "itinerary_keeps_selected_trip",
        score: Number(
            itinerary?.hotel === expected.secondHotel &&
            itinerary?.outbound === expected.outbound &&
            itinerary?.inbound === expected.inbound &&
            itinerary?.totalInr === expected.secondTotal
        ),
    },
  ];
}

fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");

// This override applies only to the eval process.
process.env.SEARCH_SERVICE_URL = `http://127.0.0.1:${fixture.address().port}`;

try {
  const experiment = await evaluate(runScenario, {
    data: "travel-planner-goa-v1",
    evaluators: [gradeTrip],
    experimentPrefix: "goa-hotel-revision",
    maxConcurrency: 1,
  });

  for (const row of experiment.results) {
    if(row.run.error || !row.run.outputs){
        console.error("UNGRADED:the planner did not finish",row.run.error);
        process.exitCode=1;
        continue;
    }
    const scores = row.evaluationResults.results;
    console.table(scores.map(({ key, score }) => ({ check: key, score })));
    if (row.run.error || scores.length !== 6 || scores.some((s) => s.score !== 1)) {
      process.exitCode = 1;
    }
  }
} finally {
  await new Promise((resolve) => fixture.close(resolve));
}