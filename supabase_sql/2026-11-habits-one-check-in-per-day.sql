-- Optional migration for databases created before v2.
--
-- The first /tracker-new page inserted a new tracker_entries row on every save,
-- so a habit could collect several rows for the same day. v2 updates the
-- existing row instead and works without this migration. Running it removes the
-- duplicates (keeping the most recently updated row per habit and day) and adds
-- a unique index so it cannot happen again.
--
-- Review before running: the DELETE is permanent. Take a backup first.

BEGIN;

DELETE FROM tracker_entries AS older
USING tracker_entries AS newer
WHERE older.user_id = newer.user_id
  AND older.tracker_item_id = newer.tracker_item_id
  AND older.date = newer.date
  AND (older.updated_at < newer.updated_at OR (older.updated_at = newer.updated_at AND older.id < newer.id));

CREATE UNIQUE INDEX IF NOT EXISTS tracker_entries_one_per_day
  ON tracker_entries (user_id, tracker_item_id, date);

COMMIT;
