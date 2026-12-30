# Running TravelPlanner

This release targets a single private sandbox host. It can demonstrate reservations and test payments. Keep real money, customer records and ticket issuance out of this deployment.

## Start and stop

Use Node.js 24, Docker Engine with Linux containers and Compose v2. Allocate sufficient memory for Elasticsearch, PostgreSQL and the Node services. From the checkout run `npm run stack`. This writes random secrets once in the ignored file `.runtime/stack.env`, builds images, migrates the four application schemas, seeds future demo inventory, rebuilds the search index, prepares notification receipts and waits for health checks.

| Action | Command |
| --- | --- |
| Prepare secrets without starting | `npm run stack -- init` |
| Validate configuration without printing secrets | `npm run stack -- check` |
| Start or rebuild | `npm run stack` |
| Check health | `npm run stack -- status` |
| Inspect recent process logs locally | `npm run stack -- logs` |
| Stop and retain volumes | `npm run stack -- down` |
| Start configured native applications with infrastructure already running | `npm start` |
| Check native ports | `npm run status` |

| Surface | Container host | Native |
| --- | --- | --- |
| App | http://localhost:8080 | http://localhost:5173 |
| API | same origin | http://localhost:4000 |
| Operations | http://127.0.0.1:14010 | http://127.0.0.1:4010 |
| Mailpit | http://127.0.0.1:18025 | http://127.0.0.1:8025 |

Native and container data are independent. Preserve the generated secrets alongside encrypted backups. Recreating the file against existing volumes can break database and broker access. Shell environment variables take precedence over the Compose env file. Never paste resolved Compose output into an issue.

For Docker Engine inside the Ubuntu WSL 2 distribution, run `npm.cmd run stack -- init` in PowerShell and add `DOCKER_WSL_UBUNTU=1` to `.runtime/stack.env`. The stack commands then invoke Docker as root inside Ubuntu. Use only with a trusted checkout. Set optional keys in that file because PowerShell variables may not cross the WSL boundary. For Docker Desktop leave this flag unset.

## Optional configuration

Add settings to `.runtime/stack.env` before running the stack again. Native installations use each service's own .env. Never use a Vite variable for a secret.

| Capability | Settings |
| --- | --- |
| Gemini | GOOGLE_API_KEY and GEMINI_MODEL |
| Traces | LANGSMITH_API_KEY, LANGSMITH_PROJECT and LANGSMITH_TRACING=true |
| Test payments | RAZORPAY_KEY_ID starting with rzp_test_, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET for signed callbacks |
| Supplier search | SERPAPI_KEY or DUFFEL_ACCESS_TOKEN |
| Web origin | FRONTEND_URL and WEB_PORT if changing the default |
| Admin | ADMIN_USER_IDS is empty by default |

A local address cannot receive external callbacks directly. Use provider test mode and a controlled HTTPS ingress for webhooks. Review the data sent to providers before enabling tracing. Keep prompts synthetic during evaluations.

## Observability and evaluation

The gateway generates a fresh X-Request-Id and forwards it downstream. Filter recent events in Operations by that ID, service or HTTP status. Request events contain timestamps, method, route category, status, duration and correlation ID. Headers, bodies, parameters and query strings are excluded. The six HTTP services emit JSON events when OPS_TOKEN is configured. The notification worker reports polling health separately.

Operations polls every four seconds. Counters reset at process restart. The p95 uses up to 200 requests per service. The dashboard samples the last 30 per poll and retains 500 events in memory. Bursts can exceed that window. For durable retention collect container stdout with a restricted log collector, apply redaction and set retention limits. Investigate offline services first, then 5xx events and the slowest downstream requests. A healthy process alone cannot verify an external provider.

The LangSmith panel reads up to 20 experiments on travel-planner-goa-v1 every five minutes. It shows inventory use, initial quote, preserved flights, revised hotel, daily coverage and trip consistency. Missing results remain ungraded. For a new experiment configure the assistant's local .env, provide that dataset in the connected workspace and run `npm run eval:goa` from the root. This sends evaluation data to Gemini and LangSmith and may incur costs. Inspect failed runs separately from low scores. CI does not require cloud keys.

## Release checks

1. Install locked dependencies with npm ci in frontend, tests and each service with a lockfile. Run `npm run check` for lint, the production build and isolated tests.
2. Start a disposable stack. Set GATEWAY_URL=http://127.0.0.1:8080 and OPS_URL=http://127.0.0.1:14010 in the test shell. Run `node --test tests/search-smoke.mjs tests/stack-smoke.mjs`. With no overrides these target native ports. They create synthetic accounts, inventory and an unconfirmed proposal.
3. Follow the README for browser, concurrency and payment checks. Use isolated databases for failure injection. The GitHub Actions workflow builds the optional MCP image and exercises a fresh stack on its own runner. It removes only that runner's volumes.
4. Review npm audit results for each package. The Prisma CLI, client and adapter use matching versions. Recheck the effect and mysql2 overrides when upgrading Prisma.

## Deployment and recovery

Deploy a reviewed checkout on a dedicated private host. Keep Docker ports loopback-only. Use SSH port forwarding for review. If adding a reverse proxy, terminate TLS there, restrict access, set FRONTEND_URL, and configure trusted client addresses through Nginx before relying on per-IP limits. Never publish the dashboard, inbox, broker, databases or individual services. Keep the local developer setup behind a firewall.

Before upgrading, stop new writes, drain the worker, and take a PostgreSQL logical backup including all schemas. With the assistant stopped snapshot the plans volume including SQLite sidecars. Preserve broker data and secrets. Test restoration on an isolated host. Record the previous build and migration versions. On a failed release stop writes, restore the previous stack and compatible snapshots, rebuild search and compare booking counts and outstanding events before reopening. Never roll an older client over an incompatible schema.

### Review findings and limits

- JWT verification at the gateway complements service ownership checks. Login and signup share a limit of 15 requests per minute per IP. General traffic is limited to 100. Internal telemetry uses separate service credentials. Nginx forwards only public API prefixes.
- Map code and styles load on demand. Nginx compresses text and caches fingerprinted assets. Measure cold and warm page loads separately. The recent latency sample is diagnostic and does not establish load capacity.
- Assistant approval state and rate limits are process-local. A restart expires pending review links. Keep one replica until these move to shared storage. PostgreSQL uses a shared application role in this sandbox. Separate least-privilege roles, isolate the internal network, replace development SMTP, centralize secret rotation and exercise restore and load tests before any public release.
