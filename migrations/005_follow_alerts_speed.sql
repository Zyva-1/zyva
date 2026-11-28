-- Follower buy alerts by email, plus instant notification delivery via LISTEN/NOTIFY.
ALTER TABLE notification_prefs ALTER COLUMN email_enabled SET DEFAULT TRUE;
ALTER TABLE notifications ADD COLUMN emailed_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION notify_new_notification() RETURNS trigger AS $$
BEGIN PERFORM pg_notify('zyva_notif', NEW.id::text); RETURN NEW; END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER notifications_notify AFTER INSERT ON notifications
  FOR EACH ROW EXECUTE FUNCTION notify_new_notification();
