/**
 * Turns technical error text (Solana logs, browser errors, provider messages) into plain words a normal person understands.
 * Used on the server (before a reason is saved or sent) and in the browser (before an error is shown).
 * Messages that are already plain pass through unchanged.
 */
const RULES: [RegExp, string][] = [
  // price moved / slippage (Jupiter 6001 = 0x1771, Raydium/others)
  [/slippage|0x1771|"Custom":6001|custom program error: 0x1771/i, 'The price moved too much while your trade was being placed. Nothing was spent. Try again, or raise Max slippage.'],
  // the coin's account is not in the shape the swap expects
  [/InvalidAccountData|invalid account data|incorrect program id|IncorrectProgramId|InvalidAccountOwner|AccountOwnedByWrongProgram/i, 'This coin cannot be bought right now because of how it is set up. Nothing was spent. Try again in a moment, or try a different amount.'],
  // no SOL for the network fee
  [/insufficient lamports|no record of a prior credit|InsufficientFundsForFee|InsufficientFundsForRent/i, 'You need a little SOL in your wallet to pay the network fee. Add a small amount of SOL and try again.'],
  // not enough of the coin being sold / paid with
  [/custom program error: 0x1\b|"Custom":1\b|insufficient funds|InsufficientFunds/i, 'You do not have enough balance for this trade. Check your amount and try again.'],
  [/AccountNotFound/i, 'Your wallet is not ready for this yet. Add a small amount of SOL first, then try again.'],
  [/ComputationalBudgetExceeded|compute budget|exceeded CUs/i, 'This trade was too complex to complete. Try a smaller amount.'],
  [/BlockhashNotFound|block height exceeded|blockhash/i, 'The trade took too long to go through. Nothing was spent. Please try again.'],
  [/TransactionExpired|expired/i, 'This took too long and expired. Nothing was spent. Please try again.'],
  // generic failed test of a trade
  [/Simulation failed|InstructionError|Program .* (failed|consumed)|custom program error/i, 'This trade could not go through, so nothing was spent. Please try again in a few seconds, or try a different amount.'],
  // browser / network
  [/Failed to fetch|NetworkError|Load failed|network request failed|ERR_INTERNET|ECONNRESET|fetch failed/i, 'Cannot reach Zyva right now. Check your internet and try again.'],
  [/aborted|AbortError|timed? ?out|ETIMEDOUT/i, 'That took too long. Check your internet and try again.'],
  [/Unexpected token|is not valid JSON|JSON\.parse|Unexpected end of JSON/i, 'Zyva had a small hiccup. Please try again.'],
  [/Request failed with status|status code \d{3}|^Request failed$/i, 'Something went wrong on our side. Please try again in a moment.'],
  // wallet / sign-in popups
  [/user rejected|rejected the request|user denied|popup.*closed|cancell?ed by user|exited_auth_flow|closed.*modal/i, 'You cancelled this. Nothing was done.'],
  [/privy.*(error|failed)|embedded wallet/i, 'Your wallet could not be opened right now. Please try again.'],
  // provider outages
  [/\b(502|503|504)\b|bad gateway|service unavailable|gateway time-?out/i, 'A service we rely on is not responding right now. Nothing was sent. Please try again soon.'],
  [/\b429\b|rate.?limit|too many requests/i, 'Too many tries in a short time. Wait a few seconds and try again.'],
];

/** Does it look like machine text? (JSON, logs, program ids, error class names, long without spaces) */
const TECHNICAL = /[{}\[\]]|\bProgram\b.*\b[1-9A-HJ-NP-Za-km-z]{32,}\b|Error:|Exception|0x[0-9a-f]{2,}|\bat\s+\w+\.\w+|undefined|\bnull\b/;

export function friendlyMessage(raw: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const msg = typeof raw === 'string' ? raw : (raw as any)?.message ?? '';
  if (!msg) return fallback;
  for (const [re, out] of RULES) if (re.test(msg)) return out;
  if (TECHNICAL.test(msg) || msg.length > 220) return fallback;
  return msg;
}
