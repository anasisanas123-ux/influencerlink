import { describe, expect, it } from "vitest";
import { analyzeComments, detectGrowthSpike, scoreAuthenticity, type Snapshot } from "@/lib/domain/authenticity";

const day = (n: number) => new Date(Date.UTC(2026, 9, 1) + n * 86_400_000);
const genuineComments = [
  "Where did you buy this from? Need it for my sister's wedding",
  "Tried this recipe last night and my kids loved it",
  "The lighting in this video is so good, what camera do you use?",
  "Is this available in Lahore as well?",
  "Bhai price kya hai iska?",
  "Finally someone reviewed this honestly, thanks",
  "I disagree about the battery life, mine lasts longer",
  "Can you do a comparison with the older model next?",
  "The colour looks different from the website photos",
  "Ordered after watching this, will update when it arrives",
];
const botComments = ["Nice", "nice pic", "🔥🔥🔥", "😍😍", "Wow", "great post", "Nice", "Amazing", "follow back", "🔥🔥🔥", "Nice", "cool"];

function snap(over: Partial<Snapshot> = {}): Snapshot {
  return {
    capturedAt: day(60),
    followers: 50_000,
    avgViews: 20_000,
    avgLikes: 1_400,
    avgComments: 60,
    audiencePkPct: 82,
    sampleComments: genuineComments,
    source: "api",
    ...over,
  };
}

describe("comment analysis", () => {
  it("separates genuine conversation from bot-style comments", () => {
    expect(analyzeComments(genuineComments).lowQualityShare).toBeLessThan(0.2);
    expect(analyzeComments(botComments).lowQualityShare).toBeGreaterThan(0.8);
  });
});

describe("growth spikes", () => {
  it("flags a sudden jump against steady growth", () => {
    const followers = [40_000, 40_300, 40_600, 40_900, 52_000, 52_300];
    const snaps = followers.map((f, i) => snap({ followers: f, capturedAt: day(i * 7) }));
    const spike = detectGrowthSpike(snaps);
    expect(spike).not.toBeNull();
    expect(spike!.gain).toBe(11_100);
  });

  it("ignores steady organic growth", () => {
    const snaps = [40_000, 40_500, 41_100, 41_600, 42_300].map((f, i) => snap({ followers: f, capturedAt: day(i * 7) }));
    expect(detectGrowthSpike(snaps)).toBeNull();
  });
});

describe("scoreAuthenticity", () => {
  it("scores a healthy API-verified account highly with high confidence", () => {
    const r = scoreAuthenticity([{ platform: "instagram", snapshots: [snap()] }]);
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.confidence).toBe("high");
    expect(r.flags).toHaveLength(0);
  });

  it("heavily penalises bought followers, bought views and bot comments", () => {
    const fake = snap({
      followers: 200_000,
      avgViews: 120_000,
      avgLikes: 250, // 0.2% of viewers like
      avgComments: 40,
      sampleComments: botComments,
      audiencePkPct: 12,
    });
    const r = scoreAuthenticity([{ platform: "instagram", snapshots: [fake] }]);
    const codes = r.flags.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["very_low_engagement", "views_without_likes", "bot_like_comments", "audience_outside_pakistan"]));
    expect(r.score).toBeLessThan(40);
  });

  it("catches bought comments even when the numbers look normal", () => {
    const r = scoreAuthenticity([{ platform: "instagram", snapshots: [snap({ sampleComments: botComments })] }]);
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["bot_like_comments", "copy_pasted_comments"]));
    expect(r.score).toBeLessThan(40); // drops out of recommendations
  });

  it("uses views-based engagement for TikTok", () => {
    const tiktok = snap({ followers: 30_000, avgViews: 100_000, avgLikes: 6_000, avgComments: 150 });
    const r = scoreAuthenticity([{ platform: "tiktok", snapshots: [tiktok] }]);
    expect(r.engagementIndex.tiktok).toBeCloseTo(6_150 / 100_000 / 0.06, 5);
    expect(r.score).toBeGreaterThanOrEqual(90);
  });

  it("marks self-reported data as lower confidence", () => {
    const r = scoreAuthenticity([{ platform: "instagram", snapshots: [snap({ source: "self_reported" })] }]);
    expect(r.confidence).toBe("low");
    expect(r.flags.map((f) => f.code)).toContain("self_reported");
  });

  it("returns a neutral, low-confidence result with no data", () => {
    expect(scoreAuthenticity([])).toMatchObject({ score: 50, confidence: "low" });
  });
});
