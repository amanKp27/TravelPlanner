# Booking confirmation email

The worker publishes each new `BookingConfirmed` event to RabbitMQ, looks up the account email in the shared PostgreSQL database, and sends a confirmation to the local Mailpit inbox. The queue contains the event ID. The worker reads the booking details from `booking.outbox_events`, the email address from `auth.users`, and stores delivery receipts in its own `notification` schema. Retain outbox rows until delivery and any redrives are complete.

## Run locally on Windows

Run the commands from the repository root. Start PostgreSQL and apply the existing auth and booking migrations. The worker uses the database URL in `services/booking-service/.env` by default. Set `DATABASE_URL` in `services/notification-service/.env` for a different database. The setup command creates the receipt table and is safe to rerun.

```powershell
npm.cmd --prefix services/notification-service ci
npm.cmd --prefix services/notification-service run db:setup
```

Start RabbitMQ 4 in Ubuntu WSL. Keep the Ubuntu session open during development. The worker connects to `amqp://127.0.0.1` by default. Set `RABBITMQ_URL` when using different broker credentials.

```powershell
wsl -d Ubuntu -u root -- systemctl start rabbitmq-server
wsl -d Ubuntu
```

Start Mailpit in a separate terminal. This command uses the verified Windows binary downloaded for the review. For a fresh machine, download Mailpit, extract it to a directory of your choice, and adjust `$mailpitDir`. The inbox database persists in that directory. [Mailpit installation](https://mailpit.axllent.org/docs/install/)

```powershell
$mailpitDir = Join-Path $env:TEMP 'travelplanner-mailpit-1.35.1'
& "$mailpitDir\mailpit.exe" --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025 --database "$mailpitDir\inbox.db" --ignore-duplicate-ids --disable-version-check
```

Start the worker in another terminal, complete a new sandbox booking, and look for the subject `Booking confirmed <booking ID>` in the [local inbox](http://127.0.0.1:8025/).

```powershell
npm.cmd --prefix services/notification-service start
```

## Delivery and retries

RabbitMQ confirms receipt before PostgreSQL records publication. The worker acknowledges each delivery after SMTP acceptance and the receipt transaction commit. Concurrent duplicate deliveries share a unique receipt key. A crash after SMTP acceptance can cause a resend before the receipt is committed. For this local demo, Mailpit deduplicates those sends using the stable Message-ID and the `--ignore-duplicate-ids` option. Other mail providers need their own delivery idempotency for the same guarantee. [Mailpit runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/)

Delivery failures wait 30 seconds in `travelplanner.booking-confirmations.retry`. After five failed attempts the event goes to `travelplanner.booking-confirmations.failed`. The worker logs the event ID and the reason. After fixing the underlying cause, a redrive can republish the failed message body to the main queue with its attempt count reset.

## Integration test

With PostgreSQL, RabbitMQ and Mailpit running, execute the following command. The test creates and removes a disposable PostgreSQL database and unique queues, starts its own booking service and worker, and leaves synthetic confirmation messages visible in Mailpit. The PostgreSQL role running the test needs permission to create databases.

```powershell
npm.cmd --prefix services/notification-service test
```
