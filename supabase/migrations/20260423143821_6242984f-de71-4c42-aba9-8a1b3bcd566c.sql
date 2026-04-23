CREATE TABLE public.notification_log (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  sent_at timestamp with time zone NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('success', 'failed')),
  onesignal_response jsonb
);

CREATE INDEX idx_notification_log_sent_at ON public.notification_log (sent_at DESC);
CREATE INDEX idx_notification_log_status_sent_at ON public.notification_log (status, sent_at DESC);

ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated can read notification log"
  ON public.notification_log
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated can insert notification log"
  ON public.notification_log
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
