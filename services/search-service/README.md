# Local inventory search

The destination search at `GET /search` accepts `destination`, `maxFlightPrice` and `maxHotelPrice`. Prices are in INR and the hotel cap is per night. A search for `Gao` can resolve to `Goa`. The response reports the matched destination.

For the Windows demo, extract the Elasticsearch 9.6.0 Windows zip under `%LOCALAPPDATA%\TravelPlanner`, start the loopback-only node with the PowerShell command in the root `run.txt`, and run the commands below from the project root. [Windows installation guide](https://www.elastic.co/docs/deploy-manage/deploy/self-managed/install-elasticsearch-with-zip-on-windows)

```powershell
npm.cmd --prefix services/search-service run demo:refresh
npm.cmd --prefix tests run test:search
```

Elasticsearch indexes destination, item ID, type, price and flight departure. PostgreSQL supplies the returned inventory records and enforces reservations. Seat or room reservations are visible immediately. After adding, removing or repricing inventory directly in PostgreSQL, run `npm.cmd --prefix services/search-service run search:reindex`. The rebuild switches the read alias after loading the replacement index.

The service defaults to `http://127.0.0.1:9200` and the alias `travelplanner-inventory`. Set `ELASTICSEARCH_URL`, `ELASTICSEARCH_INDEX`, or `ELASTICSEARCH_API_KEY` in the search service environment for another cluster. Use a separate alias for each database. If the index is unavailable, destination search uses exact city names and both price caps in PostgreSQL. The date-specific assistant tool at `/search/trip` continues to query PostgreSQL.
