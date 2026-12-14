// Pure split-payment logic, shared by the web UI and the tests.
// Amounts are handled as integer "units" (Stellar assets use 7 decimals,
// so 1 USDC = 10_000_000 units) to avoid floating-point rounding errors.

export const DECIMALS = 7;
export const BPS_TOTAL = 10_000; // 100.00% in basis points

/** Parse a human amount like "100" or "12.50" into integer units (BigInt). */
export function parseAmountToUnits(amount, decimals = DECIMALS) {
  const text = String(amount).trim();
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new Error(`Invalid amount: ${amount}`);
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > decimals) {
    throw new Error(`Too many decimal places (max ${decimals}): ${amount}`);
  }
  const padded = fraction.padEnd(decimals, "0");
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(padded || "0");
}

/** Format integer units back to a human amount string, trimming trailing zeros. */
export function formatUnits(units, decimals = DECIMALS) {
  const value = BigInt(units);
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : `${whole}`;
}

/** Convert a percentage like 70 or 12.5 to basis points (7000 / 1250). */
export function percentToBps(percent) {
  const bps = Math.round(Number(percent) * 100);
  if (!Number.isFinite(bps) || bps <= 0 || bps > BPS_TOTAL) {
    throw new Error(`Invalid percentage: ${percent}`);
  }
  return bps;
}

/**
 * Split `totalUnits` (BigInt) across recipients by basis points.
 * Each share is floored; any leftover dust goes to the last recipient so
 * the shares always add up to exactly the invoice total. The Soroban
 * contract uses the same rule, so the UI preview matches on-chain payouts.
 */
export function splitAmount(totalUnits, bpsList) {
  const total = BigInt(totalUnits);
  if (total <= 0n) throw new Error("Amount must be greater than zero");
  if (!Array.isArray(bpsList) || bpsList.length === 0) {
    throw new Error("At least one recipient is required");
  }
  const sum = bpsList.reduce((acc, bps) => acc + bps, 0);
  if (sum !== BPS_TOTAL) {
    throw new Error(`Percentages must add up to 100% (got ${sum / 100}%)`);
  }
  const shares = bpsList.map((bps) => (total * BigInt(bps)) / BigInt(BPS_TOTAL));
  const allocated = shares.reduce((acc, share) => acc + share, 0n);
  shares[shares.length - 1] += total - allocated;
  return shares;
}

/** Validate a Stellar account (G...) or contract (C...) address shape. */
export function isStellarAddress(address) {
  return /^[GC][A-Z2-7]{55}$/.test(String(address).trim());
}
