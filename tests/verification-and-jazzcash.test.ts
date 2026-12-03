import { describe, expect, it } from "vitest";
import { checkSubmission, youtubeVideoId, type SubmissionInput } from "@/lib/domain/verification";
import { buildCheckoutFields, pktTimestamp, secureHash, verifyResponse, type JazzCashConfig } from "@/lib/payments/jazzcash";

const base: SubmissionInput = {
  bookingType: "dedicated",
  platform: "youtube",
  requirements: { hashtags: ["#glowco"], mentions: ["@glowco"], mustShowProduct: false, minLiveDays: 0 },
  url: "https://www.youtube.com/watch?v=abcdefghijk",
  declarations: {},
  bookingCreatedAt: new Date("2026-11-01T00:00:00Z"),
  livePost: {
    exists: true,
    isPublic: true,
    title: "My honest GlowCo review #ad",
    description: "Thanks @glowco for sponsoring #glowco",
    publishedAt: new Date("2026-11-05T00:00:00Z"),
    views: 12_000,
    ownedByCreator: true,
  },
};

describe("deliverable checks", () => {
  it("passes a compliant live YouTube post", () => {
    expect(checkSubmission(base).status).toBe("pass");
  });

  it("fails missing disclosure, missing tags, old posts, and someone else's video", () => {
    const r = checkSubmission({
      ...base,
      livePost: { ...base.livePost!, title: "review", description: "", publishedAt: new Date("2026-10-01T00:00:00Z"), ownedByCreator: false },
    });
    expect(r.status).toBe("fail");
    expect(r.checks.filter((c) => c.status === "fail").map((c) => c.code).sort()).toEqual(["disclosure", "fresh", "owner", "tags"]);
  });

  it("fails a link to the wrong platform", () => {
    const r = checkSubmission({ ...base, platform: "instagram", url: "https://youtube.com/watch?v=x", livePost: null, declarations: { tagsAndDisclosure: true } });
    expect(r.checks.find((c) => c.code === "platform")?.status).toBe("fail");
  });

  it("falls back to creator declarations + brand review where no API exists", () => {
    const r = checkSubmission({ ...base, platform: "instagram", url: "https://www.instagram.com/p/xyz/", livePost: null, declarations: { tagsAndDisclosure: true } });
    expect(r.status).toBe("warn");
  });

  it("requires product confirmation when the brief demands it", () => {
    const r = checkSubmission({ ...base, requirements: { ...base.requirements, mustShowProduct: true } });
    expect(r.checks.find((c) => c.code === "product")?.status).toBe("fail");
  });

  it("extracts YouTube ids from all common link shapes", () => {
    expect(youtubeVideoId("https://youtu.be/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeVideoId("https://www.youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeVideoId("https://m.youtube.com/watch?v=abcdefghijk&t=3")).toBe("abcdefghijk");
    expect(youtubeVideoId("https://example.com")).toBeNull();
  });
});

describe("JazzCash signing", () => {
  const cfg: JazzCashConfig = { merchantId: "MC123", password: "pw", integritySalt: "salt123", returnUrl: "https://app.test/return", postUrl: "https://sandbox" };

  it("formats timestamps in Pakistan time", () => {
    expect(pktTimestamp(new Date("2026-12-03T20:30:05Z"))).toBe("20261204013005");
  });

  it("signs sorted non-empty fields with the integrity salt, and verifies round-trip", () => {
    const fields = buildCheckoutFields(cfg, { txnRefNo: "T1", amountPkr: 1_500, billReference: "booking-1", description: "Escrow", now: new Date("2026-12-03T00:00:00Z") });
    expect(fields.pp_Amount).toBe("150000");
    expect(fields.pp_SecureHash).toMatch(/^[0-9A-F]{64}$/);
    expect(verifyResponse(fields, cfg.integritySalt)).toBe(true);
  });

  it("rejects a tampered response", () => {
    const fields = buildCheckoutFields(cfg, { txnRefNo: "T1", amountPkr: 1_500, billReference: "b", description: "d", now: new Date() });
    expect(verifyResponse({ ...fields, pp_Amount: "100" }, cfg.integritySalt)).toBe(false);
    expect(verifyResponse({ ...fields, pp_SecureHash: "" }, cfg.integritySalt)).toBe(false);
    expect(verifyResponse(fields, "wrong-salt")).toBe(false);
  });

  it("hash ignores empty fields and field order", () => {
    const a = secureHash({ pp_B: "2", pp_A: "1", pp_C: "" }, "s");
    const b = secureHash({ pp_A: "1", pp_B: "2" }, "s");
    expect(a).toBe(b);
  });
});
