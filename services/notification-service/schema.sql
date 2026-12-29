CREATE SCHEMA IF NOT EXISTS notification;
CREATE TABLE IF NOT EXISTS notification.email_receipts (
    event_id text PRIMARY KEY,
    sent_at timestamptz NOT NULL DEFAULT now()
);
