# TravelPlanner

TravelPlanner is a local trip-planning and booking demo. The assistant searches flight and hotel inventory to quote a trip and revise it in chat. The traveler then reserves an individual seat or room from search results and pays through Razorpay Test Mode. A confirmed booking produces an email in Mailpit.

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

3. Start the gateway, auth, search, booking, payment, assistant, notification worker, and frontend using the eight service commands in [run.txt](run.txt). Run each in its own terminal. Reuse services that are already running.
4. Open the [web app](http://localhost:5173). Sign in and check that the [local inbox](http://127.0.0.1:8025/) opens.

## Walk through a trip

1. In chat, ask **Plan four days in Goa from Mumbai, from CHECK-IN to CHECK-OUT, under ₹30,000 with Seaside Inn.** Substitute the dates printed by the seed. Ask **Keep the flights and switch to the cheapest hotel. How much would I save?** For the seeded three-night stay, switching from ₹1,800 to ₹900 per night saves ₹2,700.
2. In destination search, enter **Gao**, set the maximum flight fare to **3800** and maximum nightly hotel price to **1000**. The seeded results include Air India AI-663 and Budget Stay in Goa.
3. Reserve one available room, open checkout, and complete the Razorpay test payment. Check that the booking shows **CONFIRMED**. Copy the booking ID and find the email with that ID in its subject in Mailpit.
4. Open the assistant run in your configured LangSmith project to show the inventory tool call and the follow-up conversation.

## Repeat the checks

The search check reads the running gateway. The checkout check opens Edge, creates a test account, and reserves one room in the development database. Complete the hosted test payment in the browser.

```powershell
npm.cmd --prefix tests run test:search
npm.cmd --prefix tests run test:checkout
```

The notification integration suite uses a disposable PostgreSQL database and isolated RabbitMQ queues to exercise retries and worker restarts. [Notification test prerequisites](services/notification-service/README.md#integration-test)
