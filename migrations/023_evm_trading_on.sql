-- Open buying and selling on Base, Ethereum and BNB Chain. An admin can still switch any of them off in Admin > Kill switches.
UPDATE chains SET enabled_spot = TRUE WHERE id IN ('base', 'ethereum', 'bsc');
