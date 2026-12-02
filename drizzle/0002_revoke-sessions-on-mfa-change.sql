CREATE TRIGGER revoke_staff_sessions_on_mfa_change
AFTER UPDATE OF two_factor_enabled ON user
WHEN OLD.two_factor_enabled IS NOT NEW.two_factor_enabled
BEGIN
  DELETE FROM session WHERE user_id = NEW.id;
END;
