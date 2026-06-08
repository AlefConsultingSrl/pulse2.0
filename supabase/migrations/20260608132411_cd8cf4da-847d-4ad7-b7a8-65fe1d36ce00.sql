ALTER TABLE public.notification_schedule
  ADD COLUMN IF NOT EXISTS notification_title text NOT NULL DEFAULT 'Pulse',
  ADD COLUMN IF NOT EXISTS notification_message text NOT NULL DEFAULT 'È il momento del tuo check-in Pulse 📋 Ci vogliono 2 minuti.';