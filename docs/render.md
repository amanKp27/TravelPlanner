# Render and Neon

The free deployment runs one Docker web service. The gateway serves the built React app and forwards API calls to the auth, search, booking, payment and assistant listeners on loopback. One Node process hosts all listeners. This configuration is intended for a low-traffic demo.

## Configuration

Use the repository's render.yaml Blueprint with the master branch. It selects the free plan in Singapore. Provide DATABASE_URL from a dedicated Neon project using its direct connection with pooling disabled. The Blueprint generates JWT_SECRET. Never place either value in a frontend setting or a Git commit. The container migrates the auth, search, booking and payment schemas before opening the public port. Assistant records use the assistant schema. The direct URL must support schema creation and migrations.

SerpApi, Gemini and Razorpay Test Mode are optional. Set SERPAPI_KEY for supplier search, GOOGLE_API_KEY and GEMINI_MODEL for AI planning. Only use test payment keys with a separate signed webhook secret. Check usage limits before enabling external providers. Without those keys, use Demo Mode and Find demo reservations. A demo confirmation never issues a real ticket.

## Differences from local Compose

- Search uses PostgreSQL and an immutable city index built from the same catalog. The compact fuzzy lookup covers adjacent transpositions. It does not run Elasticsearch.
- PostgreSQL holds authoritative payment idempotency records. The optional Redis cache is skipped unless REDIS_URL is supplied.
- The notification worker, RabbitMQ, Mailpit, operations UI and MCP host remain local. Do not expect confirmation emails from this deployment.
- The service can sleep during inactivity. Saved itineraries, accounts, votes, expenses and reservations persist in Postgres. In-memory chat approvals can expire. Hold expiry and refund polling resume on wake.
- All web services in the workspace share Render's free instance-hour allowance. Monitor usage in both dashboards.

## Verification

The render CI job builds deploy/render.Dockerfile, caps memory at 512 MB, runs the search and Render smoke tests against disposable Postgres, restarts the container and checks persistence. The tests create synthetic users and belong on disposable databases. For a public health check use GET /health and verify a gateway response and the application homepage.
