/**
 * Admin account + demo data. Used by `npm run db:seed`, by every Vercel deploy
 * (scripts/seed.ts), and by the admin "Reset demo data" button.
 */
import bcrypt from "bcryptjs";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "../db/connect";
import * as s from "../db/schema";
import { registerUser, updateBrandProfile } from "../services/accounts";
import { createCampaign, recomputeAuthenticity } from "../services/creators";
import { confirmPurchase, startPurchase } from "../services/purchases";
import { processPayout, requestPayout } from "../services/wallet";
import * as bk from "../services/bookings";
import {
  BOT_COMMENTS, BRAND_REVIEW_TEXT, CREATOR_REVIEW_TEXT, DEMO_BRANDS, DEMO_CHAT, DEMO_CONTACT, DEMO_CREATORS, DEMO_HISTORY,
  DEMO_PASSWORD, GENUINE_COMMENTS, MIXED_COMMENTS,
} from "./data";

const DAY = 86_400_000;
export const ADMIN_EMAIL = "admin@influencelink.pk";

/** Creates or updates the admin login from ADMIN_USERNAME / ADMIN_PASSWORD (defaults anas / 123). */
export async function ensureAdmin(db: DB, env: { username?: string; password?: string } = {}) {
  const username = (env.username || "anas").trim().toLowerCase();
  const password = env.password || "123";
  const passwordHash = await bcrypt.hash(password, 10);
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, ADMIN_EMAIL));
  if (admin) await db.update(s.users).set({ username, passwordHash }).where(eq(s.users.id, admin.id));
  else await db.insert(s.users).values({ email: ADMIN_EMAIL, username, passwordHash, name: "Anas (Admin)", role: "admin" });
  return { username, weak: password.length < 8 };
}

/** Deletes everything except admin accounts. */
export async function wipeAll(db: DB) {
  await db.execute(sql`truncate table
    contact_messages, purchases, payouts, reviews, messages, disputes, ledger_entries, payments, submissions,
    milestones, bookings, campaigns, authenticity_reports, metric_snapshots, social_accounts, creator_profiles, brand_profiles`);
  await db.delete(s.users).where(ne(s.users.role, "admin"));
}

/** Marker account that only exists in the current demo set (bump when the demo data changes). */
export const DEMO_VERSION_MARKER = "brand@roshnihome.pk";

/**
 * True when every non-admin account is a demo account, so replacing the demo data
 * cannot delete anyone's real sign-up.
 */
export async function onlyDemoAccounts(db: DB) {
  const demoBrandEmails = DEMO_BRANDS.map((b) => b.email as string);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(s.users)
    .where(and(ne(s.users.role, "admin"), sql`${s.users.email} not like '%@creator.pk'`, sql`${s.users.email} not in (${sql.join(demoBrandEmails.map((e) => sql`${e}`), sql`, `)})`));
  return Number(row.n) === 0;
}

export async function hasCurrentDemoData(db: DB) {
  const [row] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, DEMO_VERSION_MARKER));
  return Boolean(row);
}

export async function hasDemoData(db: DB) {
  const [row] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "brand")).limit(1);
  return Boolean(row);
}

export async function seedDemo(db: DB, now = new Date()) {
  // Deterministic randomness so every seed looks the same.
  let seed = 42;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
  const jitter = (n: number, pct: number) => Math.round(n * (1 + (rand() * 2 - 1) * pct));
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const ahead = (days: number) => new Date(now.getTime() + days * DAY);

  // ---------- brands ----------
  const brands: { id: string; role: "brand" }[] = [];
  for (const b of DEMO_BRANDS) {
    const id = await registerUser(db, { role: "brand", name: b.name, email: b.email, password: DEMO_PASSWORD, publicName: b.company, city: b.city });
    await updateBrandProfile(db, id, { companyName: b.company, industry: b.industry, city: b.city, website: b.website, about: b.about });
    await db.update(s.users).set({ createdAt: ago(200) }).where(eq(s.users.id, id));
    brands.push({ id, role: "brand" });
  }

  // ---------- creators with 12 weeks of stats ----------
  const creatorIds: Record<string, string> = {};
  for (const [i, c] of DEMO_CREATORS.entries()) {
    const id = await registerUser(db, { role: "creator", name: c.name, email: `${c.accounts[0].handle}@creator.pk`, password: DEMO_PASSWORD, publicName: c.display, city: c.city });
    creatorIds[c.display] = id;
    await db
      .update(s.creatorProfiles)
      .set({ niches: c.niches, bio: c.bio, ugcRatePkr: c.ugc, dedicatedRatePkr: c.dedicated, languages: ["Urdu", "English"], portfolioUrls: c.portfolio ?? [] })
      .where(eq(s.creatorProfiles.userId, id));
    await db.update(s.users).set({ createdAt: ago(190 - i * 3) }).where(eq(s.users.id, id));

    for (const a of c.accounts) {
      const [acc] = await db
        .insert(s.socialAccounts)
        .values({ creatorId: id, platform: a.platform, handle: a.handle, url: `https://example.com/${a.platform}/${a.handle}`, dataSource: "demo", ownershipVerified: !c.fake, verificationCode: `IL-DEMO${i}`, lastSyncedAt: now })
        .returning();
      const weeks = 12;
      const rows = [];
      for (let w = 0; w < weeks; w++) {
        let followers = Math.round(a.followers * (1 - (weeks - 1 - w) * 0.006));
        if (c.fake === "bought_followers" && w < 8) followers = Math.round(a.followers * 0.55 * (1 - (7 - w) * 0.004));
        const views = jitter(followers * a.viewRatio, 0.08);
        const base = a.platform === "tiktok" || a.platform === "youtube" ? views : followers;
        const last = w === weeks - 1;
        rows.push({
          socialAccountId: acc.id,
          capturedAt: new Date(now.getTime() - (weeks - 1 - w) * 7 * DAY),
          followers,
          avgViews: views,
          avgLikes: jitter(base * a.er * 0.95, 0.08),
          avgComments: Math.max(1, jitter(base * a.er * 0.05, 0.15)),
          postsSampled: 12,
          audiencePkPct: a.pk,
          // Genuine audiences: distinct comments. Bot farms: repeats from a stock list.
          sampleComments: !last
            ? []
            : c.fake === "bot_comments" || c.fake === "bought_views"
              ? Array.from({ length: 15 }, () => BOT_COMMENTS[Math.floor(rand() * BOT_COMMENTS.length)])
              : c.fake === "borderline"
                ? [...MIXED_COMMENTS]
                : [...GENUINE_COMMENTS].sort(() => rand() - 0.5),
          source: "demo" as const,
        });
      }
      await db.insert(s.metricSnapshots).values(rows);
    }
    await recomputeAuthenticity(db, id);
  }
  const C = (display: string) => ({ id: creatorIds[display], role: "creator" as const });
  const milestonesOf = (id: string) => db.select().from(s.milestones).where(eq(s.milestones.bookingId, id)).orderBy(s.milestones.seq);
  const platformOf = (display: string) => DEMO_CREATORS.find((c) => c.display === display)!.accounts[0].platform;

  async function funded(brandIdx: number, creator: ReturnType<typeof C>, input: Omit<Parameters<typeof bk.createBooking>[2], "creatorId">, createdAt: Date) {
    const id = await bk.createBooking(db, brands[brandIdx], { creatorId: creator.id, ...input }, createdAt);
    await bk.acceptBooking(db, creator, id);
    const pay = await bk.startPayment(db, brands[brandIdx], id, createdAt);
    if (pay.mode !== "simulated") throw new Error("Demo data uses test-mode payments. Unset the JAZZCASH_* variables to seed.");
    await bk.confirmPayment(db, pay.providerRef, { success: true, amountPkr: pay.amountPkr, code: "000" });
    return id;
  }

  /** Moves a finished booking's timestamps back in time so history looks real. */
  async function backdate(bookingId: string, start: Date) {
    const t = (d: number) => new Date(start.getTime() + d * DAY);
    await db.update(s.bookings).set({ createdAt: start, brandSignedAt: start, creatorSignedAt: t(0.3), fundedAt: t(1), completedAt: t(6) }).where(eq(s.bookings.id, bookingId));
    await db.update(s.milestones).set({ submittedAt: t(3), settledAt: t(5), reviewDeadline: null }).where(eq(s.milestones.bookingId, bookingId));
    const ms = await milestonesOf(bookingId);
    await db.update(s.submissions).set({ createdAt: t(3) }).where(inArray(s.submissions.milestoneId, ms.map((m) => m.id)));
    await db.update(s.ledgerEntries).set({ createdAt: t(1) }).where(and(eq(s.ledgerEntries.bookingId, bookingId), eq(s.ledgerEntries.type, "escrow_in")));
    await db.update(s.ledgerEntries).set({ createdAt: t(5) }).where(and(eq(s.ledgerEntries.bookingId, bookingId), ne(s.ledgerEntries.type, "escrow_in")));
    await db.update(s.payments).set({ createdAt: t(1), completedAt: t(1) }).where(eq(s.payments.bookingId, bookingId));
    await db.update(s.reviews).set({ createdAt: t(6) }).where(eq(s.reviews.bookingId, bookingId));
    const msgs = await db.select({ id: s.messages.id }).from(s.messages).where(eq(s.messages.bookingId, bookingId)).orderBy(s.messages.createdAt);
    for (const [i, m] of msgs.entries()) await db.update(s.messages).set({ createdAt: new Date(start.getTime() + i * 7 * 3_600_000) }).where(eq(s.messages.id, m.id));
  }

  // ---------- completed history (drives "performs well in this niche") ----------
  for (const [i, [bi, display, niche, price, rating, daysAgo]] of DEMO_HISTORY.entries()) {
    const start = ago(daysAgo);
    const creator = C(display);
    const platform = platformOf(display);
    const id = await funded(bi, creator, {
      title: `${DEMO_BRANDS[bi].company} × ${display}`, type: "dedicated", platform, niche,
      brief: `One dedicated ${platform} post introducing our product to your audience, with your honest opinion.`,
      hashtags: "#ad", mentions: "", basePkr: price, deliverBy: new Date(start.getTime() + 10 * DAY), mustShowProduct: true,
    }, start);
    if (i % 3 === 0) for (const [from, body] of DEMO_CHAT) await bk.postMessage(db, from === "brand" ? brands[bi] : creator, id, body);
    for (const [k, m] of (await milestonesOf(id)).entries()) {
      await bk.submitWork(db, creator, m.id, { url: `https://www.${platform}.com/p/demo-${i}-${k}`, productShown: true, tagsAndDisclosure: true, rawFilesIncluded: true, notes: "Final version attached." }, new Date(start.getTime() + (k + 2) * DAY));
      await bk.approveMilestone(db, brands[bi], m.id);
    }
    await bk.leaveReview(db, brands[bi], id, rating, BRAND_REVIEW_TEXT[rating]);
    await bk.leaveReview(db, creator, id, i % 7 === 3 ? 4 : 5, CREATOR_REVIEW_TEXT[i % CREATOR_REVIEW_TEXT.length]);
    await backdate(id, start);
  }

  // ---------- live bookings: one in every state worth testing ----------
  const brief = (what: string) => `${what} Keep it natural and honest; show the product in the first 5 seconds.`;

  // Brand must review: UGC submitted (GlowCo × Mahnoor)
  {
    const id = await funded(0, C("Mahnoor Styles"), { title: "Winter lip balm launch", type: "ugc", platform: "instagram", niche: "Beauty", brief: "Two 30-second UGC videos applying our lip balm, natural light, no music. We will post them on our page.", hashtags: "", mentions: "", basePkr: 13000, usageRights: true, usageRightsFeePkr: 4000, deliverBy: ahead(7) }, ago(3));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Mahnoor Styles"), m.id, { url: "https://drive.google.com/drive/folders/demo", productShown: true, rawFilesIncluded: true, notes: "Both videos in 4K plus vertical crops." });
    await bk.postMessage(db, C("Mahnoor Styles"), id, "Uploaded both videos. Let me know if you'd like a different hook in the first 3 seconds!");
  }
  // Creator must respond to an offer with a performance bonus (VoltPhone × Usman)
  await bk.createBooking(db, brands[2], { creatorId: creatorIds["Usman Plays"], title: "VoltPhone gaming test", type: "dedicated", platform: "tiktok", niche: "Gaming", brief: "Play 15 minutes of PUBG on the VoltPhone X and talk about frame rate and heating honestly.", hashtags: "#ad #voltphone", mentions: "@voltphone", basePkr: 12000, pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 50, bonusCapPkr: 8000, deliverBy: ahead(10) });
  // Creator must respond: UGC offer (Lahore Threads × Maryam)
  await bk.createBooking(db, brands[3], { creatorId: creatorIds["Maryam Wears"], title: "Winter khaddar lookbook", type: "ugc", platform: "instagram", niche: "Fashion", brief: "Three try-on videos of our winter khaddar collection for our ads. We'll send the outfits.", hashtags: "", mentions: "", basePkr: 24000, usageRights: true, usageRightsFeePkr: 6000, deliverBy: ahead(14) });
  // Brand must pay: accepted, not funded (GlowCo × Rabia)
  {
    const id = await bk.createBooking(db, brands[0], { creatorId: creatorIds["Rabia Skin Notes"], title: "Niacinamide serum explainer", type: "dedicated", platform: "instagram", niche: "Beauty", brief: brief("One reel explaining what niacinamide does and how to layer our serum."), hashtags: "#ad #glowco", mentions: "@glowco", basePkr: 9500, deliverBy: ahead(12) });
    await bk.acceptBooking(db, C("Rabia Skin Notes"), id);
  }
  // Creator must revise (Desi Masala × Saad)
  {
    const id = await funded(1, C("Saad Eats Karachi"), { title: "Nihari masala street test", type: "dedicated", platform: "instagram", niche: "Food", brief: brief("Cook nihari with our masala and compare it to a Burns Road plate."), hashtags: "#ad #desimasala", mentions: "@desimasala", basePkr: 15000, deliverBy: ahead(6) }, ago(6));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Saad Eats Karachi"), m.id, { url: "https://www.instagram.com/reel/demo-nihari/", productShown: true, tagsAndDisclosure: true }, ago(2));
    await bk.requestRevision(db, brands[1], m.id, "The masala pack only appears at the very end. Please show it while cooking too.");
  }
  // Admin must decide: open dispute (VoltPhone × Fahad)
  {
    const id = await funded(2, C("Fahad on Wheels"), { title: "VoltPhone car mount review", type: "dedicated", platform: "youtube", niche: "Tech", brief: brief("Review our magnetic car mount on a city drive."), hashtags: "#ad", mentions: "", basePkr: 18000, deliverBy: ahead(3) }, ago(9));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Fahad on Wheels"), m.id, { url: "https://www.youtube.com/watch?v=demoFahad01", productShown: true, tagsAndDisclosure: true }, ago(3));
    await bk.postMessage(db, brands[2], id, "The video spends 9 minutes on the car and 20 seconds on our mount.");
    await bk.postMessage(db, C("Fahad on Wheels"), id, "The brief said a city drive review. The mount is on screen the whole time.");
    await bk.openDispute(db, brands[2], m.id, "Product barely featured: about 20 seconds of focus in a 10 minute video, brief asked for a review of the mount.");
  }
  // Brand must accept bonus views (Desi Masala × Sana)
  {
    const id = await funded(1, C("Sana's Kitchen"), { title: "Biryani masala reel + views bonus", type: "dedicated", platform: "instagram", niche: "Food", brief: brief("One biryani reel using our masala."), hashtags: "#ad #desimasala", mentions: "", basePkr: 14000, pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 100, bonusCapPkr: 6000, bonusMeasureAfterDays: 7, deliverBy: ago(5) }, ago(20));
    const [post, bonus] = await milestonesOf(id);
    await bk.submitWork(db, C("Sana's Kitchen"), post.id, { url: "https://www.instagram.com/reel/demo-biryani/", productShown: true, tagsAndDisclosure: true }, ago(12));
    await bk.approveMilestone(db, brands[1], post.id);
    await bk.reportBonusViews(db, C("Sana's Kitchen"), bonus.id, 48_700, "https://drive.google.com/file/d/demo-insights");
  }
  // Two-step deal half done (VoltPhone × Hamza)
  {
    const id = await funded(2, C("Hamza Tech PK"), { title: "VoltPhone X full review", type: "dedicated", platform: "youtube", niche: "Tech", brief: brief("Full review: camera, battery, gaming, value for money."), hashtags: "#ad #voltphone", mentions: "@voltphone", basePkr: 35000, deliverBy: ahead(9) }, ago(5));
    const [script] = await milestonesOf(id);
    await bk.submitWork(db, C("Hamza Tech PK"), script.id, { url: "https://docs.google.com/document/d/demo-script", productShown: true, rawFilesIncluded: true, notes: "Script and shot list attached." }, ago(3));
    await bk.approveMilestone(db, brands[2], script.id);
  }
  // Work in progress, nothing submitted yet (FitFuel × Iqra)
  {
    const id = await funded(4, C("Iqra Wellness"), { title: "High-protein sehri ideas", type: "dedicated", platform: "instagram", niche: "Health", brief: brief("Three sehri recipes using FitFuel bars, posted as one carousel."), hashtags: "#ad #fitfuel", mentions: "@fitfuel", basePkr: 10000, deliverBy: ahead(8) }, ago(2));
    for (const [from, body] of DEMO_CHAT.slice(0, 3)) await bk.postMessage(db, from === "brand" ? brands[4] : C("Iqra Wellness"), id, body);
  }
  // Overdue: creator missed the deadline, brand can dispute (Roshni Home × Noor)
  {
    const id = await funded(5, C("Noor Home Diaries"), { title: "Block-print cushion styling", type: "dedicated", platform: "instagram", niche: "Home & Decor", brief: brief("Style our block-print cushions in a small living room."), hashtags: "#ad #roshnihome", mentions: "", basePkr: 13000, deliverBy: ahead(1.5) }, ago(1));
    await db.update(s.bookings).set({ createdAt: ago(16), fundedAt: ago(15) }).where(eq(s.bookings.id, id));
    await db.update(s.milestones).set({ dueDate: ago(2) }).where(eq(s.milestones.bookingId, id));
    await bk.postMessage(db, brands[5], id, "Hi Noor, the post was due two days ago. Any update?");
  }

  // ---------- paid extras ----------
  async function grant(user: { id: string; role: "brand" | "creator" }, product: "featured_listing" | "creator_premium" | "brand_premium") {
    const st = await startPurchase(db, user, product);
    if (st.mode === "simulated") await confirmPurchase(db, st.providerRef, { success: true, amountPkr: st.amountPkr });
  }
  await grant(brands[0], "brand_premium");
  await grant(brands[3], "brand_premium");
  await grant(C("Ayesha Glows"), "creator_premium");
  await grant(C("Maryam Wears"), "creator_premium");
  await grant(C("Mahnoor Styles"), "featured_listing");
  await grant(C("Saad Eats Karachi"), "featured_listing");
  await grant(C("Amna Decor"), "featured_listing");

  // ---------- payouts: some already paid, some waiting ----------
  for (const [display, amount, ref, daysAgo] of [["Ayesha Glows", 25_000, "TID8812345", 50], ["Hamza Tech PK", 40_000, "TID8812399", 35], ["Maryam Wears", 15_000, "IBFT-55120", 20]] as const) {
    await requestPayout(db, creatorIds[display], { amountPkr: amount, method: "JazzCash 0300-1234567" });
    const [p] = await db.select({ id: s.payouts.id }).from(s.payouts).where(and(eq(s.payouts.creatorId, creatorIds[display]), eq(s.payouts.status, "requested")));
    await processPayout(db, p.id, true, ref);
    await db.update(s.payouts).set({ createdAt: ago(daysAgo + 1), processedAt: ago(daysAgo) }).where(eq(s.payouts.id, p.id));
  }
  await requestPayout(db, creatorIds["Ayesha Glows"], { amountPkr: 20_000, method: "JazzCash 0300-1234567" });
  await requestPayout(db, creatorIds["Sana's Kitchen"], { amountPkr: 15_000, method: "Easypaisa 0345-7654321" });
  await requestPayout(db, creatorIds["Bilal Lifts"], { amountPkr: 12_000, method: "Meezan IBAN PK36MEZN0000001234567890" });

  // ---------- campaigns ----------
  const camp = (bi: number, c: Parameters<typeof createCampaign>[2]) => createCampaign(db, brands[bi].id, c);
  await camp(0, { title: "Summer sunscreen push", niche: "Beauty", type: "dedicated", platform: "instagram", city: "Karachi", budgetPkr: 20000, brief: "SPF 50 gel sunscreen for oily skin." });
  await camp(0, { title: "Lip balm UGC pack", niche: "Beauty", type: "ugc", city: "", platform: "", budgetPkr: 10000, brief: "Short UGC clips for our ads." });
  await camp(1, { title: "Ramadan recipes", niche: "Food", type: "dedicated", city: "", platform: "", budgetPkr: 15000, brief: "Recipes using our spice mixes." });
  await camp(2, { title: "Budget phone reviews", niche: "Tech", type: "dedicated", platform: "youtube", city: "", budgetPkr: 40000, brief: "Honest review of VoltPhone X." });
  await camp(3, { title: "Eid collection launch", niche: "Fashion", type: "dedicated", platform: "instagram", city: "Lahore", budgetPkr: 18000, brief: "Eid pret collection, styling reels." });
  await camp(4, { title: "New Year fitness challenge", niche: "Fitness", type: "dedicated", platform: "", city: "", budgetPkr: 16000, brief: "30-day challenge with FitFuel bars." });
  await camp(5, { title: "Small-space makeovers", niche: "Home & Decor", type: "ugc", platform: "", city: "Karachi", budgetPkr: 12000, brief: "Before/after room makeovers using our lamps." });

  // ---------- contact form inbox ----------
  for (const [i, c] of DEMO_CONTACT.entries()) await db.insert(s.contactMessages).values({ ...c, createdAt: ago(i + 1) });

  return { brands: DEMO_BRANDS.length, creators: DEMO_CREATORS.length, bookings: DEMO_HISTORY.length + 11 };
}
