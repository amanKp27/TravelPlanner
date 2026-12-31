# Rovia

Rovia is the app in the TravelPlanner repository. The existing project directory, Docker volumes, storage keys and deployment URLs keep their names so upgrades preserve local data.

## Try the new interface

- Search manually or type a request into Ask Mira. Review the request in Plan a Trip before submitting it. Explore compares featured destinations with indicative two-night budgets. Trending appears after at least three qualifying searches for a featured destination. Counts are held per server in hourly buckets for up to 24 hours.
- In a live plan, try “show my budget”, “compare hotels” or “is it going to rain?” for a view of saved data. Try “compare Goa and Jaipur” for an editorial comparison. Choosing a different hotel requests a revised plan. Live checkout stays with the seller. Demo Mode retains the explicit reservation and payment flow.
- The model can select an allowlisted view. React renders the controls from the stored itinerary and provider quotes. The model cannot supply markup or trigger payments.
- With local Vite running and the tests dependencies installed, run `node tests/rovia-ui.mjs` for the mocked Edge UI checks. Set `BROWSER_CHANNEL` to another installed Chromium channel if needed.


Plan a trip, compare dated inventory, approve reservations, and track confirmations. The React app combines a Gemini and LangGraph planner with an explicit traveler review step. Local reservations use simulated inventory, Razorpay Test Mode and Mailpit. Supplier links open external checkout. No airline tickets or hotel vouchers are issued here.

![TravelPlanner destination and flight search](docs/screens/search.jpg)

## Live and Demo modes

The header switches between two experiences. Live opens by default with SerpApi or live Duffel access. Search results link to external providers when available. My Trips shows saved live plans. External purchases stay with the seller. Without a supplier key or with test credentials, the first visit opens Demo Mode. Switching to Live still provides direct travel searches. Provider failures never substitute simulated prices.

Demo Mode keeps local reservations, approval links, test checkout and booking history separate from live plans. A tab remembers your choice through refresh. Wishlist and expenses belong to your account. Price alerts follow the selected mode.

## Try a two-minute demo

1. Choose **Demo Mode** in the header. Search for a flight from Mumbai to Goa for a future date. Compare the sandbox fares and change the price limit.
2. Sign in with a test account. In **Plan a Trip**, select **Find demo reservations**.
3. Select just the hotel and review the dates and price. Until you approve, the proposal creates no hold.
4. After approval, open **My Trips**, refresh, and inspect the pending stay. Release it when finished. Payment requires Razorpay test credentials.

<details>
<summary>Trip review and mobile search</summary>

![Mumbai to Goa itinerary with separately selectable flights and stay](docs/screens/plan.jpg)
<img src="docs/screens/mobile.jpg" width="300" alt="TravelPlanner mobile search">

</details>

## Engineering highlights

- **Reservation integrity** — The assistant rechecks selected prices and pauses for explicit approval. Booking tests cover concurrent requests and repeated approval.
- **Payment recovery** — Idempotency records and refund reconciliation support retries after an interrupted provider response.
- **AI evaluation** — Six LangSmith checks cover tool use, quote accuracy, itinerary coverage and consistency after a hotel change.
- **Operations** — The private dashboard correlates gateway and downstream requests. GitHub Actions builds a clean stack and tests the user-facing gateway.

## Quick start with containers

Install Node.js 24 and Docker with Compose v2. From the repository root run:

```sh
npm run stack
```

Open the [web app](http://localhost:8080), [operations dashboard](http://127.0.0.1:14010) or [test inbox](http://127.0.0.1:18025). Search for a future trip and use Demo Mode to review individual legs. Gemini chat and test payments need provider keys. Container data is separate from the native setup.

[Render and Neon](docs/render.md) | [Oracle Cloud deployment](docs/oracle.md) | [Deployment and monitoring](docs/operations.md) | [MCP travel tools](docs/mcp.md) | [Native Windows setup](#first-run-from-a-clean-checkout-on-windows)

## Architecture

```mermaid
flowchart LR
  Web[React / Nginx] --> Gateway
  MCP[Local MCP host] --> Gateway
  Gateway --> Auth & Search & Booking & Payment & Assistant
  Assistant --> Search & Booking
  Assistant --> SQLite & Gemini & LangSmith
  Booking --> Search
  Payment --> Redis & Booking & Razorpay
  Search --> Elasticsearch
  Auth & Booking & Search & Payment --> PostgreSQL
  PostgreSQL --> Worker
  Worker --> RabbitMQ --> Worker
  Worker --> Mailpit
  Operations --> Gateway & Auth & Search & Booking & Payment & Assistant & Worker & LangSmith
```

## First run from a clean checkout on Windows

Use Node.js 24 with npm and a running PostgreSQL server. Create an empty database named `travelplanner` owned by your development role. The setup applies the checked-in migrations to four schemas in that database. Use a separate database for each copy of the project.

On a new local PostgreSQL installation, run these commands with its `bin` directory on your PATH. The first prompts for a password for the new application role.

```powershell
createuser -h 127.0.0.1 -U postgres --pwprompt travelplanner_app
createdb -h 127.0.0.1 -U postgres -O travelplanner_app travelplanner
```

From the repository root, put the following line in a private root `.env` file, substituting your own PostgreSQL username and URL-encoded password.

```dotenv
TRAVEL_DATABASE_URL=postgresql://USERNAME:PASSWORD@127.0.0.1:5432/travelplanner
```

```powershell
node --env-file=.env scripts/init-env.mjs
.\scripts\install-local.ps1
```

The first command generates shared signing and service credentials and writes the six local environment files. Run it once. The second installs the locked dependencies, generates the Prisma clients, and applies pending migrations.

- In `services/payment-service/.env`, set your Razorpay **test** key ID, key secret, and webhook signing secret. Start Redis on port 6379.
- In `services/ai-assistant-service/.env`, set `GOOGLE_API_KEY` and a `GEMINI_MODEL` enabled for that key. To record traces, also set `LANGSMITH_TRACING=true` and your LangSmith API key.
- For fuzzy search, follow the [Elasticsearch setup](services/search-service/README.md). For email, install RabbitMQ 4 and Mailpit and follow the [notification setup](services/notification-service/README.md). Use separate Elasticsearch aliases and RabbitMQ queues when running multiple databases side by side.

## Start the configured Windows workspace

1. Start PostgreSQL, Redis, RabbitMQ, Mailpit, and the local Elasticsearch node. The inbox and broker commands are in the [notification guide](services/notification-service/README.md). The Elasticsearch command is in [run.txt](run.txt).
2. From the repo root, refresh the demo dates and index. Keep the printed Mumbai–Goa check-in and check-out dates for the walkthrough.

   ```powershell
   npm.cmd --prefix services/search-service run demo:refresh
   npm.cmd --prefix services/notification-service run db:setup
   ```

3. Run `npm.cmd start` once. Use `npm.cmd run status` to check readiness. Open [operations](http://127.0.0.1:4010) to inspect requests and evaluations.
4. Open the [web app](http://localhost:5173). Sign in and check that the [local inbox](http://127.0.0.1:8025/) opens.

## SerpApi flight and hotel search

Set `SERPAPI_KEY` in the private `services/search-service/.env` file and refresh the browser. SerpApi takes priority when both providers are configured. Search supports one-way and round-trip flights for up to nine adults and single-room hotel searches for up to four adults. Select an outbound flight to see return options. Fares are in INR. Complete payment on the seller's website. External bookings are managed by that seller.

Choosing a return flight, checking sellers, searching transit, and loading attractions can each use a provider search. Result filters run locally, while changing the hotel amenity requires another search.

## Live search and external reservations

- Optionally set `SEARCHAPI_KEY` in the search service's private environment for [flight](https://www.searchapi.io/docs/google-flights-api) and [hotel](https://www.searchapi.io/docs/google-hotels-api) searches when SerpApi is unavailable or returns no results. The backup hands off to the seller or Google Travel. SerpApi seller tokens, return selection, amenity filters and price alerts stay with SerpApi. Never put supplier keys in frontend variables.
- The gateway limits direct supplier searches to 12 per IP per minute. The search process combines concurrent identical requests and reuses successful initial results for five minutes. `SERPAPI_DAILY_LIMIT` and `SEARCHAPI_DAILY_LIMIT` default to 25 and 10 attempts per UTC day. Set either to 0 to disable calls. The counters reset on restart and are independent per process. Check provider dashboards for actual remaining credits.
- In Trains, enter Mumbai and Goa or use station codes. [Train data by Loko](https://loko.devh.in/docs/trains-between-stations) loads from the browser after a user action. Check nearby boarding stations and use IRCTC for seats, fares and tickets. Same-day results offer status checks. The AI service keeps using train-preferred transit directions, also available as a fallback when direct schedules are unavailable.
- Compare one-way INR flight results with train times and enter the total rail fare from IRCTC. Optional [Frankfurter](https://frankfurter.dev/) conversions are indicative. Filters and checkout amounts retain their original currency.
- In Explore, select two to five mapped venues to preview a shorter route. The itinerary also offers previews for mapped stops. These use straight-line distances, preserve endpoints and leave saved times untouched. Check road travel times in Maps. Missing attraction photos can be looked up on Wikipedia.
- Under Live → My Trips → External reservations, import one calendar event (.ics) or a labeled .txt file up to 250 KB. Review local dates, particularly UTC calendar times. Only reviewed fields and up to four reference characters are stored privately. Imported records do not verify or change supplier bookings. Example text file

```text
Flight: Example Air 123
Route: Mumbai to Goa
Date: 2030-01-02
Reference: ABC1234
```

## Optional Duffel flight and hotel search

Create an access token in the [Duffel dashboard](https://app.duffel.com/) and set `DUFFEL_ACCESS_TOKEN` in the private `services/search-service/.env` file. Refresh the web app. Search selects Duffel when its token is configured and SerpApi is absent. Choose **Local sandbox** to exercise Razorpay and the local booking system. The planner also offers provider comparisons for outbound flights, hotels and return flights.

Provider searches use one adult, economy or one room. Hotel searches use a 10 km radius around the resolved destination. Results retain the supplier currency. Use **Refresh fare** or **Check room rates** before making a decision. This integration supports offer discovery and rechecking. Issuing tickets and purchasing hotel reservations require a separate supplier checkout and payment integration.

## Live trip planner

Open **Plan a Trip** and sign in. Add your saved travel preferences and enter a route, dates, budget and interests. The live planner uses Gemini, SerpApi and Open-Meteo. It compares independent one-way flight quotes and hotel stay totals. A daily allowance applies to the whole group on every travel day, including check-out. The optional rail estimate covers both directions for the group. Unpriced rail travel leaves a partial total. Forecasts are available only within the [Open-Meteo forecast horizon](https://open-meteo.com/en/docs).

Use **Revise day** below a schedule to change one date while keeping the other days and quotes. **Refresh prices** repeats provider research. Saved conversations and preferences are scoped to each signed-in account in `services/ai-assistant-service/plans.sqlite`, created locally at startup and excluded from Git. Download the text guide for offline access or use the browser print dialog to save a PDF.

Live offers open seller checkout. The **Demo Mode** tab uses local inventory for approved reservations, Razorpay test payments and Mailpit confirmations.

## Walk through a sandbox trip

The sandbox resolves cities from GeoNames via `all-the-cities` and nearby airports via `airport-data-js`. Dated searches and the planner share PostgreSQL inventory. When no schedule exists for a supported airport pair and date within the next 366 days, the search service creates simulated flights. Cities without existing hotels receive simulated lodging options. Existing reservations continue to count against availability. All flight dates and times in the booking interface use IST.

Use **Search live availability** to check supplier sites. Sandbox fares, hotels, reservations, and Razorpay test payments are for demonstrations only.

1. In **Demo Mode**, ask **Plan four days in Goa from Mumbai, from CHECK-IN to CHECK-OUT, under ₹30,000 with Seaside Inn.** Substitute the dates printed by the seed. Ask **Keep the flights and switch to the cheapest hotel. How much would I save?** For the seeded three-night stay, switching from ₹1,800 to ₹900 per night saves ₹2,700.
2. Check the selected flights, hotel, and estimated total beside the chat. Choose **Review hotel** to reserve only the selected stay. Each flight has its own reservation. **Review booking options** lists alternatives. You can also open **Search** as a guest. Try **Gao** in the destination field with the seeded dates. Under **Flights**, a ₹3,800 fare cap includes AI-663 from Mumbai. Under **Hotels**, a ₹1,000 nightly cap includes Budget Stay when rooms are available.
3. Review the dates and full quoted price, sign in if prompted, and confirm the reservation. Three nights at Budget Stay cost ₹2,700 for one room. Complete the Razorpay test payment, then open **My Trips** to check the confirmed reservation. Find the matching booking ID in Mailpit.
4. Refresh **My Trips** and open **Booking details** to verify the travel dates, amount, and payment status. Use **Pending** to resume an unfinished payment. Open the assistant run in LangSmith to inspect the inventory lookup and follow-up conversation.

## Assistant checkout

Open **Plan a Trip → Demo Mode** after signing in. Build a plan in chat or choose **Find demo reservations** for a quick search with the current route and dates. The quick path selects the lowest available flight fares and room price for one traveler. Train-only searches offer the stay separately. Live itineraries can start a separate sandbox search for the same dates. Seller offers and train links never create local reservations.

1. Select up to three items, choose a saved traveler or enter the name and contact email, and choose **Check prices and review**. The LangGraph workflow checks each item and pauses for approval. A quote expires in two minutes and holds no inventory.
2. Review any changed prices. **Approve and reserve** saves the traveler details with the reservations. The booking service rechecks availability and the approved prices inside a single transaction. A conflict rolls back all new holds. An identical retry returns the original group.
3. Open **My Trips → View whole trip and payments** to resume after refresh. Complete a separate Razorpay test payment for each item before its 15-minute hold expires. The account inbox receives one confirmation per item. **Release remaining holds** cancels unpaid items only. Individual paid cancellations follow the existing refund rules.

Unapproved quotes live in the assistant process. A restart requires a new quote. Committed groups persist in PostgreSQL. Direct ticket issuance and external seller checkout are outside this sandbox workflow.

Run `node --test services/ai-assistant-service/bookingAgent.test.js` for price-change, expiry and recovery cases. With local services running, `node tests/booking-agent.mjs` creates an isolated user and three sandbox holds, simulates dismissal of checkout and releases those holds. It does not charge a payment method.

## Trip tools and sandbox booking management

On an existing installation, deploy booking migrations and regenerate the client as shown below before restarting services. With the infrastructure running, use `node scripts/local.mjs` to start missing app processes or `node scripts/local.mjs --check` to check default ports. The email worker reports its last successful polling cycle on loopback port 4006. Restart older processes first so that the launcher sees their new health endpoints.

- Sign in and open **My Trips** for bookings, wishlist, expenses and price alerts. Destination and expense records are private to the account. Expenses are manually entered in INR and grouped by trip name.
- Choose **Watch price** on a sandbox or Google Travel result. The app checks sandbox watches while open and updates matching live offers on repeat searches. **Check price** requests a fresh search. The lower-price banner is in-app only. Acknowledging it changes the comparison price.
- Open a saved **Live planner** trip and expand **Share itinerary & plan together**. Anyone with the link can read the published route, transport, hotel and daily notes. Review those notes for personal information. Signed-in guests can suggest and vote. The owner edits the plan and explicitly republishes changes. Revocation removes group ideas and disables the link. Localhost links require access to this local app.
- New sandbox bookings hold inventory for 15 minutes. The worker checks overdue holds every 15 seconds. Existing undated holds retain their previous behavior. Use **Cancel booking** in My Trips to return inventory. Confirmed bookings can be cancelled before departure or before the hotel check-in day in India. A late captured payment reported by verification or webhook is queued for a test refund if its booking has closed.
- Only Razorpay test keys enable refund processing. A cancelled booking and a processed refund are separate states. Refresh My Trips for the provider status. Investigate FAILED or REVIEW entries against the provider dashboard before taking further action. Transactions with external travel sellers must be managed with that seller.
- No administrator is assigned by default. Analytics require a trusted user ID in the booking service's private `ADMIN_USER_IDS` environment variable. Multiple IDs use commas. The server checks access on every analytics request. The dashboard shows aggregate sandbox figures by booking date in IST.

The following checks use the running local stack. The browser checks create test accounts and the trip tools check creates and cancels a sandbox stay. The booking check uses an isolated flight fixture in the configured development database. The refund test uses a simulated provider.

```powershell
node --test services/ai-assistant-service/tools.test.js services/payment-service/test/refunds.test.js
node tests/group-planning.mjs
node tests/trip-tools.mjs
Push-Location services/booking-service
node lifecycle-check.mjs
Pop-Location
```

## Repeat the checks

Dated hotel reservations use the booking and search schemas in the same PostgreSQL database. Pending and confirmed stays hold rooms from check-in up to check-out. Older bookings keep their original totals and their existing inventory deductions. On an existing checkout, apply pending booking migrations and regenerate the client before starting the booking service.

```powershell
Push-Location services/booking-service
node node_modules/prisma/build/index.js migrate deploy
npm.cmd run db:generate
Pop-Location
```

The search check reads the running gateway. The checkout check opens Edge, creates a test account, and reserves one room in the development database. Complete the hosted test payment in the browser.

```powershell
npm.cmd --prefix tests run test:search
npm.cmd --prefix tests run test:checkout
```

To exercise checkout from a live Gemini conversation, run `npm.cmd --prefix tests run test:checkout -- --chat` with the assistant running. This check finds a seeded three-night Mumbai–Goa trip, checks the hotel ID and nightly price against the chat inventory, and verifies the confirmed booking and its Mailpit email. Each run reserves one Budget Stay room.

The notification integration suite uses a disposable PostgreSQL database and isolated RabbitMQ queues to exercise retries and worker restarts. [Notification test prerequisites](services/notification-service/README.md#integration-test)
