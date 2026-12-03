/**
 * Paid extras (business plan, "Proposed pricing"). Change prices and limits here.
 * Rule from the plan: premium must NOT buy better search ranking. Featured listings
 * are a clearly labelled placement and only break ties in recommendations.
 */
export type Product = "featured_listing" | "creator_premium" | "brand_premium";

export const PRODUCTS: Record<Product, { name: string; pricePkr: number; days: number; role: "creator" | "brand"; perks: string[] }> = {
  featured_listing: {
    name: "Featured listing",
    pricePkr: 500,
    days: 30,
    role: "creator",
    perks: [
      "\"Featured\" label on your profile card",
      "Shown first in creator search (clearly labelled)",
      "Wins ties in campaign recommendations; never outranks a better match",
    ],
  },
  creator_premium: {
    name: "Creator Premium",
    pricePkr: 1_000,
    days: 30,
    role: "creator",
    perks: ["\"Pro\" badge on your profile", "Up to 12 portfolio links (free: 6)", "Re-check your authenticity score any time (free: monthly)", "Payout requests handled first"],
  },
  brand_premium: {
    name: "Brand Premium",
    pricePkr: 2_500,
    days: 30,
    role: "brand",
    perks: ["Unlimited campaigns (free: 3)", "Top 20 recommendations per campaign (free: top 5)", "Disputes reviewed first"],
  },
};

export const LIMITS = {
  free: { portfolioLinks: 6, campaigns: 3, recommendations: 5 },
  premium: { portfolioLinks: 12, campaigns: Infinity, recommendations: 20 },
  /** Even premium creators can re-check at most this often. */
  recheckCooldownHours: 24,
} as const;

/** Buying again extends from the current end date if still active, otherwise from now. */
export function extendPeriod(currentUntil: Date | null, now: Date, days: number): { start: Date; end: Date } {
  const start = currentUntil && currentUntil.getTime() > now.getTime() ? currentUntil : now;
  return { start, end: new Date(start.getTime() + days * 86_400_000) };
}

export function isActive(until: Date | null | undefined, now: Date): boolean {
  return until != null && until.getTime() > now.getTime();
}
