-- Automatic risk checks no longer set a permanent block (they re-run and can clear). Clear blocks they set earlier, and re-check those tokens.
UPDATE tokens SET blocked = false, risk_checked_at = NULL WHERE risk_level = 'blocked';
