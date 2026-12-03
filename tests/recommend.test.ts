import { describe, expect, it } from "vitest";
import { recommend, scoreCreator, type CampaignInput, type CreatorInput } from "@/lib/domain/recommend";

const campaign: CampaignInput = { niche: "Beauty", type: "dedicated", platform: "instagram", city: "Karachi", budgetPkr: 15_000 };

function creator(over: Partial<CreatorInput> = {}): CreatorInput {
  return {
    id: "c",
    niches: ["Beauty", "Fashion"],
    city: "Karachi",
    dedicatedRatePkr: 12_000,
    ugcRatePkr: 8_000,
    platforms: ["instagram"],
    authenticityScore: 92,
    engagementIndex: { instagram: 1.1 },
    audiencePkPct: 85,
    completedBookings: 0,
    completedInNiche: 0,
    avgRating: null,
    avgRatingInNiche: null,
    onTimeRate: null,
    disputesLost: 0,
    featured: false,
    ...over,
  };
}

describe("recommendations", () => {
  it("excludes creators on the wrong platform, wrong niche, or flagged high-risk", () => {
    expect(scoreCreator(campaign, creator({ platforms: ["tiktok"] }))).toBeNull();
    expect(scoreCreator(campaign, creator({ niches: ["Tech"] }))).toBeNull();
    expect(scoreCreator(campaign, creator({ authenticityScore: 25 }))).toBeNull();
  });

  it("ranks proven niche performers above newcomers", () => {
    const proven = creator({ id: "proven", completedBookings: 8, completedInNiche: 6, avgRating: 4.8, avgRatingInNiche: 4.9, onTimeRate: 1 });
    const newbie = creator({ id: "new" });
    const ranked = recommend(campaign, [newbie, proven]);
    expect(ranked.map((r) => r.creatorId)).toEqual(["proven", "new"]);
    expect(ranked[0].reasons.join(" ")).toMatch(/Completed 6 Beauty campaigns/);
  });

  it("penalises over-budget creators and explains why", () => {
    const pricey = scoreCreator(campaign, creator({ dedicatedRatePkr: 21_000 }))!;
    const fits = scoreCreator(campaign, creator())!;
    expect(pricey.score).toBeLessThan(fits.score);
    expect(pricey.warnings.join(" ")).toMatch(/above the budget/);
  });

  it("prefers higher authenticity at equal everything else", () => {
    const a = scoreCreator(campaign, creator({ authenticityScore: 95 }))!;
    const b = scoreCreator(campaign, creator({ authenticityScore: 55 }))!;
    expect(a.score).toBeGreaterThan(b.score);
    expect(b.warnings.join(" ")).toMatch(/suspicious/);
  });

  it("featured listings only break ties; they never outrank a better match", () => {
    const better = creator({ id: "better", completedBookings: 5, completedInNiche: 5, avgRating: 5, avgRatingInNiche: 5, onTimeRate: 1 });
    const featured = creator({ id: "featured", featured: true });
    const twin = creator({ id: "twin" });
    const ranked = recommend(campaign, [twin, featured, better]).map((r) => r.creatorId);
    expect(ranked).toEqual(["better", "featured", "twin"]);
  });

  it("scores stay within 0-100", () => {
    const r = scoreCreator(campaign, creator({ completedBookings: 50, completedInNiche: 50, avgRating: 5, avgRatingInNiche: 5, onTimeRate: 1, engagementIndex: { instagram: 9 } }))!;
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.score).toBeGreaterThan(90);
  });
});
