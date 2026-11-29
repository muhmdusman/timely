-- Habits schema used by /habits (run after supabase-schema.sql).
-- Safe to run more than once.
--
-- The app reads and writes:
--   tracker_items   (id, user_id, title, description, created_at, updated_at)
--   tracker_entries (id, user_id, tracker_item_id, date, status, description, created_at, updated_at)
--
-- The older `tracker_logs` table from the first /tracker prototype is no longer used.

CREATE TABLE IF NOT EXISTS tracker_items (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS tracker_entries (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  tracker_item_id UUID REFERENCES tracker_items(id) ON DELETE CASCADE NOT NULL,
  date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'partial', 'not')),
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE (user_id, tracker_item_id, date)
);

CREATE INDEX IF NOT EXISTS idx_tracker_items_user_id ON tracker_items(user_id);
CREATE INDEX IF NOT EXISTS idx_tracker_entries_user_date ON tracker_entries(user_id, date);
CREATE INDEX IF NOT EXISTS idx_tracker_entries_item_id ON tracker_entries(tracker_item_id);

ALTER TABLE tracker_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracker_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own tracker items" ON tracker_items;
DROP POLICY IF EXISTS "Users can insert own tracker items" ON tracker_items;
DROP POLICY IF EXISTS "Users can update own tracker items" ON tracker_items;
DROP POLICY IF EXISTS "Users can delete own tracker items" ON tracker_items;

CREATE POLICY "Users can view own tracker items"
  ON tracker_items FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own tracker items"
  ON tracker_items FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own tracker items"
  ON tracker_items FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own tracker items"
  ON tracker_items FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own tracker entries" ON tracker_entries;
DROP POLICY IF EXISTS "Users can insert own tracker entries" ON tracker_entries;
DROP POLICY IF EXISTS "Users can update own tracker entries" ON tracker_entries;
DROP POLICY IF EXISTS "Users can delete own tracker entries" ON tracker_entries;

CREATE POLICY "Users can view own tracker entries"
  ON tracker_entries FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own tracker entries"
  ON tracker_entries FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own tracker entries"
  ON tracker_entries FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own tracker entries"
  ON tracker_entries FOR DELETE USING (auth.uid() = user_id);

DROP TRIGGER IF EXISTS update_tracker_items_updated_at ON tracker_items;
CREATE TRIGGER update_tracker_items_updated_at
  BEFORE UPDATE ON tracker_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_tracker_entries_updated_at ON tracker_entries;
CREATE TRIGGER update_tracker_entries_updated_at
  BEFORE UPDATE ON tracker_entries
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
