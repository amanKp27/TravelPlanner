# TravelPlanner MCP server

Use a trusted local MCP host with stdio. The host starts one server per traveler. Install dependencies with `npm ci --prefix services/mcp-server`. Start TravelPlanner first.

```json
{
  "mcpServers": {
    "travelplanner": {
      "command": "node",
      "args": ["C:/absolute/path/to/TravelPlanner/services/mcp-server/server.mjs"],
      "env": {
        "GATEWAY_URL": "http://localhost:4000",
        "TRAVEL_WEB_URL": "http://localhost:5173"
      }
    }
  }
}
```

Use the full path on your machine. For a containerized application both URLs can point to http://localhost:8080. For account tools inject TRAVEL_USER_TOKEN into the server environment through the host's secret settings. Use the signed-in traveler's current access token from /login. Never provide a signing secret, password, service credential or token in a chat. Renew the user session after expiry. The token has the user's normal permissions, so keep the host private.

| Tool | Arguments | Result |
| --- | --- | --- |
| search_trip | from, to, checkIn, checkOut | Dated sandbox options for one traveler |
| quote_item | itemType (FLIGHT or HOTEL), itemId, both dates for hotels | Current price without a hold |
| prepare_booking | Same as search_trip, optional railOnly | Account-bound review URL and item totals |
| list_bookings | Optional limit from 1 to 30 | Own recent reservations without traveler contact details |

Use ISO dates. Ask for a Mumbai to Goa search using future dates, then request a proposal. Open the returned link in the same account, select items, verify final prices and approve. Approval and payment happen in the browser. Rail checkout remains with the operator. If a link expires prepare a new proposal after checking My Trips.

To use the container as a stdio command from the project root after starting the stack, set TRAVEL_USER_TOKEN securely in the parent environment and run

```sh
docker compose --env-file .runtime/stack.env --profile tools build mcp
docker compose --env-file .runtime/stack.env --profile tools run --rm -T --no-deps -e TRAVEL_USER_TOKEN mcp
```

The server waits for an MCP client on stdin. Run `npm test --prefix services/mcp-server` for an offline protocol check.
