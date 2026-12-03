/**
 * Creator recommendations for a campaign — the weighted score from the business plan:
 *   niche relevance 30%, budget fit 25%, audience/location fit 20%,
 *   engagement quality 15%, reliability 10%.
 * Every score comes with reasons so brands can see why a creator was suggested.
 */
import { RECOMMENDATION_MIN_AUTHENTICITY, type Platform } from "./authenticity";

export const WEIGHTS = { niche: 0.3, budget: 0.25, audience: 0.2, engagement: 0.15, reliability: 0.1 } as const;

export type CampaignInput = {
  niche: string;
  type: "ugc" | "dedicated";
  platform: Platform | null;
  city: string | null; // null = nationwide
  budgetPkr: number;
};

export type CreatorInput = {
  id: string;
  niches: string[]; // first = primary
  city: string;
  dedicatedRatePkr: number;
  ugcRatePkr: number;
  platforms: Platform[];
  authenticityScore: number | null;
  /** Engagement vs benchmark per platform (1 = typical), from the authenticity check. */
  engagementIndex: Partial<Record<Platform, number>>;
  audiencePkPct: number | null;
  /** Track record on this platform. */
  completedBookings: number;
  completedInNiche: number;
  avgRating: number | null; // 1-5
  avgRatingInNiche: number | null;
  onTimeRate: number | null; // 0-1
  disputesLost: number;
  featured: boolean;
};

export type Recommendation = {
  creatorId: string;
  score: number; // 0-100
  parts: Record<keyof typeof WEIGHTS, number>; // each 0-1
  reasons: string[];
  warnings: string[];
};

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function priceFor(c: CreatorInput, type: CampaignInput["type"]): number {
  return type === "ugc" ? c.ugcRatePkr : c.dedicatedRatePkr;
}

export function nicheScore(c: CreatorInput, niche: string, reasons: string[]): number {
  const idx = c.niches.findIndex((n) => eq(n, niche));
  if (idx === -1) return 0;
  let s = idx === 0 ? 0.65 : 0.5;
  // Proven performance in this niche on the platform: volume × quality.
  if (c.completedInNiche > 0) {
    const volume = Math.min(1, c.completedInNiche / 5);
    const quality = c.avgRatingInNiche != null ? (c.avgRatingInNiche - 1) / 4 : 0.6;
    s += 0.35 * volume * quality;
    reasons.push(
      `Completed ${c.completedInNiche} ${niche} campaign${c.completedInNiche === 1 ? "" : "s"} here` +
        (c.avgRatingInNiche != null ? `, rated ${c.avgRatingInNiche.toFixed(1)}/5` : ""),
    );
  } else {
    reasons.push(idx === 0 ? `${niche} is their main niche` : `Also creates ${niche} content`);
  }
  return clamp01(s);
}

export function budgetScore(price: number, budget: number): number {
  if (price <= 0) return 0.3; // rate not set
  if (price <= budget) return 1;
  // Linearly lose fit until 50% over budget.
  return clamp01(1 - (price - budget) / (budget * 0.5));
}

export function audienceScore(c: CreatorInput, city: string | null): number {
  const cityFit = city == null ? 1 : eq(c.city, city) ? 1 : 0.4;
  const pk = c.audiencePkPct == null ? 0.7 : clamp01(c.audiencePkPct / 70);
  return 0.5 * cityFit + 0.5 * pk;
}

export function engagementScore(c: CreatorInput, platform: Platform | null): number {
  const indexes = platform ? [c.engagementIndex[platform]] : Object.values(c.engagementIndex);
  const vals = indexes.filter((v): v is number => typeof v === "number");
  const idx = vals.length ? Math.max(...vals) : 0.6; // unknown → slightly below typical
  const quality = clamp01(idx / 1.2);
  const trust = c.authenticityScore == null ? 0.6 : c.authenticityScore / 100;
  return quality * trust;
}

export function reliabilityScore(c: CreatorInput): number {
  // New creators get a neutral score so they are not buried (cold start).
  if (c.completedBookings === 0) return 0.6;
  const rating = c.avgRating != null ? (c.avgRating - 1) / 4 : 0.6;
  const onTime = c.onTimeRate ?? 0.8;
  const disputePenalty = Math.min(0.5, c.disputesLost * 0.15);
  const experience = Math.min(1, c.completedBookings / 10);
  return clamp01((0.5 * rating + 0.35 * onTime + 0.15 * experience) - disputePenalty);
}

export function scoreCreator(campaign: CampaignInput, c: CreatorInput): Recommendation | null {
  // Hard filters: must be on the requested platform, and not flagged high-risk.
  if (campaign.platform && !c.platforms.includes(campaign.platform)) return null;
  if (c.authenticityScore != null && c.authenticityScore < RECOMMENDATION_MIN_AUTHENTICITY) return null;

  const reasons: string[] = [];
  const warnings: string[] = [];
  const price = priceFor(c, campaign.type);

  const parts = {
    niche: nicheScore(c, campaign.niche, reasons),
    budget: budgetScore(price, campaign.budgetPkr),
    audience: audienceScore(c, campaign.city),
    engagement: engagementScore(c, campaign.platform),
    reliability: reliabilityScore(c),
  };

  if (parts.niche === 0) return null; // wrong niche entirely: not a recommendation

  if (price > 0 && price <= campaign.budgetPkr) reasons.push(`Rate PKR ${price.toLocaleString()} fits the budget`);
  else if (price > campaign.budgetPkr) warnings.push(`Rate PKR ${price.toLocaleString()} is above the budget`);
  if (campaign.city && eq(c.city, campaign.city)) reasons.push(`Based in ${c.city}`);
  if (c.audiencePkPct != null && c.audiencePkPct >= 70) reasons.push(`${Math.round(c.audiencePkPct)}% of audience in Pakistan`);
  const ei = campaign.platform ? c.engagementIndex[campaign.platform] : undefined;
  if (ei != null && ei >= 1.2) reasons.push("Engagement above typical for their size");
  if (c.authenticityScore != null && c.authenticityScore >= 75) reasons.push("Passed authenticity checks");
  if (c.authenticityScore != null && c.authenticityScore < 75) warnings.push("Some suspicious-engagement signals; review before booking");
  if (c.authenticityScore == null) warnings.push("Authenticity not checked yet");
  if (c.completedBookings === 0) warnings.push("New on InfluenceLink, no completed bookings yet");
  if (c.avgRating != null && c.avgRating >= 4.5 && c.completedBookings >= 3) reasons.push(`Rated ${c.avgRating.toFixed(1)}/5 by brands`);

  const weighted =
    parts.niche * WEIGHTS.niche +
    parts.budget * WEIGHTS.budget +
    parts.audience * WEIGHTS.audience +
    parts.engagement * WEIGHTS.engagement +
    parts.reliability * WEIGHTS.reliability;

  return { creatorId: c.id, score: Math.round(weighted * 100), parts, reasons, warnings };
}

/**
 * Ranks creators for a campaign. Featured (paid) listings are NOT boosted in the
 * score — the plan says premium must not buy fair ranking — they only win ties.
 */
export function recommend(campaign: CampaignInput, creators: CreatorInput[], limit = 20): Recommendation[] {
  const byId = new Map(creators.map((c) => [c.id, c]));
  return creators
    .map((c) => scoreCreator(campaign, c))
    .filter((r): r is Recommendation => r !== null)
    .sort((a, b) => b.score - a.score || Number(byId.get(b.creatorId)!.featured) - Number(byId.get(a.creatorId)!.featured))
    .slice(0, limit);
}
