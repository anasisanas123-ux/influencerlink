/**
 * Suspicious-engagement detection (rule-based).
 *
 * Produces a 0–100 authenticity score plus human-readable flags. Per the business plan,
 * these are INDICATORS, not proof: they rank and warn, and anything serious goes to a
 * human reviewer. Nobody is suspended automatically.
 *
 * Benchmarks are rough industry heuristics and are meant to be tuned with real data.
 */

export type Platform = "instagram" | "tiktok" | "youtube" | "facebook";
export type Source = "api" | "self_reported" | "demo";

export type Snapshot = {
  capturedAt: Date;
  followers: number;
  avgViews: number | null;
  avgLikes: number | null;
  avgComments: number | null;
  audiencePkPct: number | null;
  sampleComments: string[];
  source: Source;
};

export type AccountInput = { platform: Platform; snapshots: Snapshot[] };

export type Flag = {
  code: string;
  severity: "low" | "medium" | "high";
  platform?: Platform;
  detail: string;
};

export type AuthenticityResult = {
  score: number; // 0-100, higher = more trustworthy
  confidence: "high" | "medium" | "low";
  flags: Flag[];
  /** Per-account engagement rate relative to the benchmark (1 = typical). */
  engagementIndex: Partial<Record<Platform, number>>;
};

const PENALTY = { low: 5, medium: 15, high: 35 } as const;

/**
 * Typical engagement rate by platform and size.
 * Instagram/Facebook: (likes+comments)/followers. TikTok/YouTube: (likes+comments)/views.
 */
export function benchmarkEngagement(platform: Platform, followers: number): number {
  switch (platform) {
    case "instagram":
      return followers < 10_000 ? 0.04 : followers < 100_000 ? 0.025 : followers < 500_000 ? 0.015 : 0.01;
    case "facebook":
      return followers < 10_000 ? 0.02 : followers < 100_000 ? 0.012 : 0.008;
    case "tiktok":
      return 0.06;
    case "youtube":
      return 0.035;
  }
}

/** Views per post as a share of followers below which views look inconsistent with the audience. */
const MIN_VIEW_RATIO: Record<Platform, number> = { instagram: 0.05, facebook: 0.02, tiktok: 0.05, youtube: 0.01 };

export function engagementRate(platform: Platform, s: Snapshot): number | null {
  const interactions = (s.avgLikes ?? 0) + (s.avgComments ?? 0);
  if (s.avgLikes == null) return null;
  if (platform === "tiktok" || platform === "youtube") {
    return s.avgViews && s.avgViews > 0 ? interactions / s.avgViews : null;
  }
  return s.followers > 0 ? interactions / s.followers : null;
}

// ---------- comment analysis ----------

const GENERIC_PHRASES = [
  "nice", "nice pic", "nice post", "great", "great post", "awesome", "amazing", "wow", "cool",
  "love it", "love this", "beautiful", "superb", "good", "very nice", "so nice", "lovely",
  "great content", "keep it up", "follow me", "follow back", "check my profile", "dm me",
  "nice one", "first", "mashallah", "zabardast", "outstanding",
];

function normalize(c: string): string {
  return c
    .toLowerCase()
    .replace(/[@#]\w+/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** A comment is "low quality" if it is emoji-only, a stock phrase, or an exact duplicate. */
export function analyzeComments(comments: string[]): { lowQualityShare: number; duplicateShare: number; sample: number } {
  const list = comments.map((c) => c.trim()).filter(Boolean);
  if (list.length === 0) return { lowQualityShare: 0, duplicateShare: 0, sample: 0 };
  // Emoji-only comments normalise to "", so compare those by their raw text instead.
  const key = (c: string) => normalize(c) || `raw:${c.replace(/\s+/g, "")}`;
  const counts = new Map<string, number>();
  for (const c of list) counts.set(key(c), (counts.get(key(c)) ?? 0) + 1);
  let low = 0;
  let dup = 0;
  for (const c of list) {
    const n = normalize(c);
    const isDup = (counts.get(key(c)) ?? 0) > 1;
    if (isDup) dup++;
    if (n.length === 0 || GENERIC_PHRASES.includes(n) || n.split(" ").length <= 1 || isDup) low++;
  }
  return { lowQualityShare: low / list.length, duplicateShare: dup / list.length, sample: list.length };
}

// ---------- follower growth ----------

/**
 * Looks for a single jump in followers that is far larger than the account's normal
 * growth (typical of bought followers). Returns the worst spike, or null.
 */
export function detectGrowthSpike(snapshots: Snapshot[]): { gain: number; pctOfBase: number; timesNormal: number } | null {
  const s = [...snapshots].sort((a, b) => a.capturedAt.getTime() - b.capturedAt.getTime());
  if (s.length < 4) return null;
  const perDay: { gain: number; base: number; rate: number }[] = [];
  for (let i = 1; i < s.length; i++) {
    const days = Math.max(1, (s[i].capturedAt.getTime() - s[i - 1].capturedAt.getTime()) / 86_400_000);
    const gain = s[i].followers - s[i - 1].followers;
    perDay.push({ gain, base: s[i - 1].followers, rate: gain / days });
  }
  const rates = perDay.map((p) => Math.max(0, p.rate)).sort((a, b) => a - b);
  const median = rates[Math.floor(rates.length / 2)];
  let worst: { gain: number; pctOfBase: number; timesNormal: number } | null = null;
  for (const p of perDay) {
    const timesNormal = p.rate / Math.max(median, 1);
    const pct = p.base > 0 ? p.gain / p.base : 0;
    if (timesNormal >= 5 && pct >= 0.05 && (!worst || timesNormal > worst.timesNormal)) {
      worst = { gain: p.gain, pctOfBase: pct, timesNormal };
    }
  }
  return worst;
}

// ---------- main ----------

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function scoreAuthenticity(accounts: AccountInput[]): AuthenticityResult {
  const flags: Flag[] = [];
  const engagementIndex: AuthenticityResult["engagementIndex"] = {};
  let usable = 0;
  let apiBacked = 0;

  for (const acc of accounts) {
    const snaps = [...acc.snapshots].sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime());
    const latest = snaps[0];
    if (!latest) continue;
    usable++;
    if (latest.source === "api") apiBacked++;
    const p = acc.platform;

    // 1. Engagement rate vs benchmark
    const er = engagementRate(p, latest);
    if (er != null) {
      const bench = benchmarkEngagement(p, latest.followers);
      const index = er / bench;
      engagementIndex[p] = index;
      if (index < 0.15) {
        flags.push({ code: "very_low_engagement", severity: "high", platform: p, detail: `Engagement is ${pct(er)}, far below the ~${pct(bench)} typical for this size. Often a sign of bought or inactive followers.` });
      } else if (index < 0.35) {
        flags.push({ code: "low_engagement", severity: "medium", platform: p, detail: `Engagement is ${pct(er)}, well below the ~${pct(bench)} typical for this size.` });
      } else if (index > 4 && latest.followers > 5_000) {
        flags.push({ code: "unusually_high_engagement", severity: "low", platform: p, detail: `Engagement is ${pct(er)}, over 4× typical. Can indicate engagement pods or bought likes.` });
      }
    }

    // 2. Views vs followers (are the followers actually watching?)
    if (latest.avgViews != null && latest.followers > 1_000) {
      const ratio = latest.avgViews / latest.followers;
      if (ratio < MIN_VIEW_RATIO[p]) {
        flags.push({ code: "views_below_followers", severity: "medium", platform: p, detail: `Average views are only ${pct(ratio)} of followers, so most followers never see the posts.` });
      }
    }

    // 3. Likes vs views (bought views have no one behind them to like)
    if (latest.avgViews != null && latest.avgLikes != null && latest.avgViews >= 5_000) {
      const likeRate = latest.avgLikes / latest.avgViews;
      if (likeRate < 0.003) {
        flags.push({ code: "views_without_likes", severity: "high", platform: p, detail: `Posts average ${latest.avgViews.toLocaleString()} views but only ${pct(likeRate)} of viewers like them. Typical of purchased views.` });
      } else if (likeRate < 0.008) {
        flags.push({ code: "low_like_to_view", severity: "medium", platform: p, detail: `Only ${pct(likeRate)} of viewers like the posts, lower than normal.` });
      }
    }

    // 4. Comments vs likes
    if (latest.avgLikes != null && latest.avgComments != null && latest.avgLikes >= 200) {
      const cpl = latest.avgComments / latest.avgLikes;
      if (cpl > 0.25) {
        flags.push({ code: "comment_heavy", severity: "low", platform: p, detail: `There is roughly one comment for every ${Math.round(1 / cpl)} likes, unusually many. Check for comment pods or bots.` });
      } else if (cpl < 0.002) {
        flags.push({ code: "no_conversation", severity: "low", platform: p, detail: "Posts get likes but almost no comments." });
      }
    }

    // 5. Comment quality
    const comments = snaps.flatMap((s) => s.sampleComments).slice(0, 200);
    const cq = analyzeComments(comments);
    if (cq.sample >= 10) {
      if (cq.lowQualityShare >= 0.6) {
        flags.push({ code: "bot_like_comments", severity: "high", platform: p, detail: `${pct(cq.lowQualityShare)} of sampled comments are generic, emoji-only or copy-pasted.` });
      } else if (cq.lowQualityShare >= 0.4) {
        flags.push({ code: "generic_comments", severity: "medium", platform: p, detail: `${pct(cq.lowQualityShare)} of sampled comments are generic or repeated.` });
      }
      // Real audiences almost never post word-for-word identical comments; bot farms do.
      if (cq.duplicateShare >= 0.3) {
        flags.push({ code: "copy_pasted_comments", severity: "high", platform: p, detail: `${pct(cq.duplicateShare)} of sampled comments are word-for-word copies of each other.` });
      }
    }

    // 6. Follower growth spikes
    const spike = detectGrowthSpike(snaps);
    if (spike) {
      flags.push({ code: "follower_spike", severity: spike.pctOfBase >= 0.15 ? "high" : "medium", platform: p, detail: `Gained ${spike.gain.toLocaleString()} followers (${pct(spike.pctOfBase)}) in one period, ${Math.round(spike.timesNormal)}× the normal growth rate.` });
    }

    // 7. Audience location (brands on this platform target Pakistan)
    if (latest.audiencePkPct != null && latest.audiencePkPct < 30) {
      flags.push({ code: "audience_outside_pakistan", severity: latest.audiencePkPct < 15 ? "medium" : "low", platform: p, detail: `Only ${latest.audiencePkPct.toFixed(0)}% of the audience is in Pakistan.` });
    }

    if (latest.source === "self_reported") {
      flags.push({ code: "self_reported", severity: "low", platform: p, detail: "Stats were entered by the creator from screenshots, not read from the platform. Not independently verified." });
    }
  }

  if (usable === 0) {
    return { score: 50, confidence: "low", flags: [{ code: "no_data", severity: "low", detail: "No account statistics yet." }], engagementIndex };
  }

  const penalty = flags.reduce((s, f) => s + PENALTY[f.severity], 0);
  // Penalties are averaged over accounts so a creator with 3 healthy accounts and one
  // weak one isn't scored the same as a creator whose only account is weak.
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty / Math.sqrt(usable))));
  const confidence = apiBacked === usable ? "high" : apiBacked > 0 ? "medium" : "low";
  return { score, confidence, flags, engagementIndex };
}

/** Labels shown to brands. Below 40 the creator is left out of recommendations. */
export function authenticityLabel(score: number | null): { label: string; tone: "good" | "warn" | "bad" | "none" } {
  if (score == null) return { label: "Not checked yet", tone: "none" };
  if (score >= 75) return { label: "Looks authentic", tone: "good" };
  if (score >= 40) return { label: "Some warning signs", tone: "warn" };
  return { label: "High risk, under review", tone: "bad" };
}

export const RECOMMENDATION_MIN_AUTHENTICITY = 40;
