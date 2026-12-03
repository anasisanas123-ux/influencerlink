/** Platform commission on completed bookings (business plan: 15%). */
export const COMMISSION_RATE = 0.15;

/**
 * Split a released amount into the platform's commission and the creator's share.
 * Amounts are whole rupees; the two parts always add up exactly to `amountPkr`.
 */
export function splitRelease(amountPkr: number): { commission: number; creator: number } {
  assertWholePkr(amountPkr);
  const commission = Math.round(amountPkr * COMMISSION_RATE);
  return { commission, creator: amountPkr - commission };
}

export function assertWholePkr(n: number): void {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Invalid PKR amount: ${n}`);
}

export function formatPkr(n: number): string {
  return `PKR ${n.toLocaleString("en-PK")}`;
}
