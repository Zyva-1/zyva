-- Track blockhash validity so an order is only marked `expired` once its tx can no longer land.
ALTER TABLE orders ADD COLUMN blockhash TEXT;
ALTER TABLE orders ADD COLUMN last_valid_block_height BIGINT;
ALTER TABLE orders ADD COLUMN signed_tx TEXT;      -- base64 signed tx, used only for rebroadcast of the SAME tx
ALTER TABLE orders ADD COLUMN fee_leg_amount NUMERIC(78,0);
