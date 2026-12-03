/**
 * Admin account + demo data. Usage:
 *   npm run db:seed            (local PGlite; stop `npm run dev` first, PGlite allows one process)
 *   npm run db:seed -- --reset (wipe local database first)
 * With DATABASE_URL set it seeds Neon instead. Vercel runs this on every deploy:
 *   - the admin account is always created/updated from ADMIN_USERNAME / ADMIN_PASSWORD
 *     (defaults: anas / 123; set a strong ADMIN_PASSWORD on a public deployment)
 *   - demo data is only added to an empty database, and not at all if SEED_DEMO_DATA=false
 *
 * Every demo brand/creator password is: demo1234
 */
import "dotenv/config";
import fs from "node:fs";
import { eq } from "drizzle-orm";
import { connect } from "../src/lib/db/connect";
import * as s from "../src/lib/db/schema";
import { registerUser } from "../src/lib/services/accounts";
import { createCampaign, recomputeAuthenticity } from "../src/lib/services/creators";
import { confirmPurchase, startPurchase } from "../src/lib/services/purchases";
import { requestPayout } from "../src/lib/services/wallet";
import * as bk from "../src/lib/services/bookings";

const PASSWORD = "demo1234";
const DAY = 86_400_000;

// Deterministic randomness so every seed looks the same.
let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const jitter = (n: number, pct: number) => Math.round(n * (1 + (rand() * 2 - 1) * pct));

const GENUINE = [
  "Where can I buy this in Karachi?", "Tried it after your last video, honestly worth it", "Bhai iski price kya hai?",
  "Can you review the cheaper version too?", "Your editing keeps getting better", "Ordered! Will tell you how it goes",
  "Is this halal certified?", "Mine arrived broken, how do I contact them?", "The colour looks different from the website",
  "Please do a part 2 with the full routine", "Lahore mein available hai?", "This saved me so much time, thank you",
  "Which camera do you shoot on?", "I prefer the old packaging honestly", "Made this for iftar, family loved it",
];
const BOT = ["Nice", "nice pic", "🔥🔥🔥", "😍😍😍", "Wow", "great post", "Nice", "Amazing", "follow back", "🔥🔥🔥", "Nice", "cool", "👍", "Superb", "Nice"];

type Profile = {
  name: string; display: string; city: string; niches: string[]; ugc: number; dedicated: number; bio: string;
  accounts: { platform: "instagram" | "tiktok" | "youtube" | "facebook"; handle: string; followers: number; viewRatio: number; er: number; pk: number }[];
  fake?: "bought_followers" | "bought_views" | "bot_comments";
};

const CREATORS: Profile[] = [
  { name: "Ayesha Khan", display: "Ayesha Glows", city: "Karachi", niches: ["Beauty", "Fashion"], ugc: 9000, dedicated: 18000, bio: "Skincare that works on Karachi humidity. Honest reviews only.", accounts: [{ platform: "instagram", handle: "ayeshaglows", followers: 84000, viewRatio: 0.45, er: 0.032, pk: 86 }, { platform: "tiktok", handle: "ayeshaglows", followers: 120000, viewRatio: 0.9, er: 0.075, pk: 81 }] },
  { name: "Hamza Ali", display: "Hamza Tech PK", city: "Lahore", niches: ["Tech", "Gaming"], ugc: 12000, dedicated: 35000, bio: "Phone and gadget reviews in Urdu. Budget picks every Friday.", accounts: [{ platform: "youtube", handle: "hamzatechpk", followers: 310000, viewRatio: 0.18, er: 0.045, pk: 78 }, { platform: "instagram", handle: "hamzatechpk", followers: 52000, viewRatio: 0.3, er: 0.022, pk: 80 }] },
  { name: "Sana Malik", display: "Sana's Kitchen", city: "Karachi", niches: ["Food", "Lifestyle"], ugc: 7000, dedicated: 14000, bio: "Desi recipes in under 15 minutes.", accounts: [{ platform: "instagram", handle: "sanaskitchen", followers: 46000, viewRatio: 0.5, er: 0.041, pk: 91 }, { platform: "facebook", handle: "sanaskitchenpk", followers: 150000, viewRatio: 0.12, er: 0.014, pk: 88 }] },
  { name: "Bilal Ahmed", display: "Bilal Lifts", city: "Islamabad", niches: ["Fitness", "Health"], ugc: 8000, dedicated: 16000, bio: "Natural training, desi diet plans.", accounts: [{ platform: "instagram", handle: "bilallifts", followers: 61000, viewRatio: 0.4, er: 0.029, pk: 74 }, { platform: "tiktok", handle: "bilallifts", followers: 95000, viewRatio: 1.1, er: 0.068, pk: 70 }] },
  { name: "Zainab Raza", display: "Zainab Wanders", city: "Lahore", niches: ["Travel", "Lifestyle"], ugc: 10000, dedicated: 22000, bio: "Northern areas, budget trips, hidden spots.", accounts: [{ platform: "instagram", handle: "zainabwanders", followers: 128000, viewRatio: 0.35, er: 0.019, pk: 72 }, { platform: "youtube", handle: "zainabwanders", followers: 89000, viewRatio: 0.2, er: 0.04, pk: 69 }] },
  { name: "Usman Tariq", display: "Usman Plays", city: "Rawalpindi", niches: ["Gaming", "Comedy"], ugc: 6000, dedicated: 12000, bio: "PUBG, Valorant and bad jokes.", accounts: [{ platform: "tiktok", handle: "usmanplays", followers: 210000, viewRatio: 0.8, er: 0.07, pk: 83 }, { platform: "youtube", handle: "usmanplays", followers: 64000, viewRatio: 0.25, er: 0.05, pk: 85 }] },
  { name: "Mahnoor Iqbal", display: "Mahnoor Styles", city: "Karachi", niches: ["Fashion", "Beauty"], ugc: 6500, dedicated: 11000, bio: "Eastern wear styling and lawn season hauls.", accounts: [{ platform: "instagram", handle: "mahnoorstyles", followers: 23000, viewRatio: 0.6, er: 0.055, pk: 93 }, { platform: "tiktok", handle: "mahnoorstyles", followers: 41000, viewRatio: 0.95, er: 0.08, pk: 90 }] },
  { name: "Fahad Sheikh", display: "Fahad on Wheels", city: "Karachi", niches: ["Automotive", "Tech"], ugc: 11000, dedicated: 28000, bio: "Car reviews, ownership costs, modifications.", accounts: [{ platform: "youtube", handle: "fahadonwheels", followers: 175000, viewRatio: 0.22, er: 0.038, pk: 76 }] },
  { name: "Hira Nadeem", display: "Hira Teaches", city: "Lahore", niches: ["Education", "Parenting"], ugc: 5000, dedicated: 9000, bio: "Study tips for O/A levels and MDCAT.", accounts: [{ platform: "youtube", handle: "hirateaches", followers: 58000, viewRatio: 0.3, er: 0.05, pk: 89 }, { platform: "tiktok", handle: "hirateaches", followers: 77000, viewRatio: 0.7, er: 0.065, pk: 88 }] },
  { name: "Saad Qureshi", display: "Saad Eats Karachi", city: "Karachi", niches: ["Food", "Travel"], ugc: 8000, dedicated: 15000, bio: "Street food from Burns Road to Do Darya.", accounts: [{ platform: "instagram", handle: "saadeatskhi", followers: 98000, viewRatio: 0.42, er: 0.027, pk: 90 }, { platform: "tiktok", handle: "saadeatskhi", followers: 140000, viewRatio: 1.0, er: 0.07, pk: 87 }] },
  { name: "Noor Fatima", display: "Noor Home Diaries", city: "Islamabad", niches: ["Home & Decor", "Lifestyle"], ugc: 7500, dedicated: 13000, bio: "Small-space decor on a budget.", accounts: [{ platform: "instagram", handle: "noorhomediaries", followers: 34000, viewRatio: 0.5, er: 0.038, pk: 84 }] },
  { name: "Ali Raza", display: "Ali Money Talks", city: "Lahore", niches: ["Finance", "Education"], ugc: 9000, dedicated: 20000, bio: "Personal finance in Urdu: saving, investing, freelancing.", accounts: [{ platform: "youtube", handle: "alimoneytalks", followers: 120000, viewRatio: 0.2, er: 0.042, pk: 82 }, { platform: "instagram", handle: "alimoneytalks", followers: 41000, viewRatio: 0.3, er: 0.026, pk: 85 }] },
  { name: "Kiran Shah", display: "Kiran Fit Mom", city: "Karachi", niches: ["Fitness", "Parenting"], ugc: 6000, dedicated: 10000, bio: "Postpartum fitness and family meals.", accounts: [{ platform: "instagram", handle: "kiranfitmom", followers: 18000, viewRatio: 0.55, er: 0.06, pk: 92 }] },
  { name: "Daniyal Hassan", display: "Dani Laughs", city: "Lahore", niches: ["Comedy", "Lifestyle"], ugc: 9000, dedicated: 25000, bio: "Sketches about desi families.", accounts: [{ platform: "tiktok", handle: "danilaughs", followers: 480000, viewRatio: 0.7, er: 0.08, pk: 79 }, { platform: "facebook", handle: "danilaughs", followers: 260000, viewRatio: 0.15, er: 0.011, pk: 81 }] },
  { name: "Rabia Anwar", display: "Rabia Skin Notes", city: "Lahore", niches: ["Beauty", "Health"], ugc: 5500, dedicated: 9500, bio: "Dermatology student. Ingredients explained.", accounts: [{ platform: "instagram", handle: "rabiaskinnotes", followers: 12000, viewRatio: 0.7, er: 0.065, pk: 88 }, { platform: "tiktok", handle: "rabiaskinnotes", followers: 26000, viewRatio: 1.2, er: 0.09, pk: 85 }] },
  // --- deliberately fake accounts (for the detector to catch) ---
  { name: "Faraz Mirza", display: "Faraz Luxe", city: "Karachi", niches: ["Fashion", "Lifestyle"], ugc: 15000, dedicated: 40000, bio: "Luxury lifestyle. DM for collabs.", fake: "bought_followers", accounts: [{ platform: "instagram", handle: "farazluxe", followers: 210000, viewRatio: 0.03, er: 0.003, pk: 22 }] },
  { name: "Mehwish Javed", display: "Mehwish Beauty World", city: "Karachi", niches: ["Beauty"], ugc: 8000, dedicated: 17000, bio: "Beauty, makeup, giveaways!", fake: "bot_comments", accounts: [{ platform: "instagram", handle: "mehwishbeautyworld", followers: 67000, viewRatio: 0.4, er: 0.03, pk: 61 }] },
  { name: "Taimoor Baig", display: "Taimoor Viral", city: "Lahore", niches: ["Tech", "Comedy"], ugc: 10000, dedicated: 30000, bio: "Viral videos every day.", fake: "bought_views", accounts: [{ platform: "tiktok", handle: "taimoorviral", followers: 150000, viewRatio: 2.5, er: 0.004, pk: 35 }] },
];

const BRANDS = [
  { name: "Sara Ahmed", company: "GlowCo Skincare", industry: "Beauty", city: "Karachi", email: "brand@glowco.pk" },
  { name: "Omar Farooq", company: "Desi Masala Co.", industry: "Food", city: "Lahore", email: "brand@desimasala.pk" },
  { name: "Imran Siddiqui", company: "VoltPhone", industry: "Tech", city: "Karachi", email: "brand@voltphone.pk" },
];

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset && !process.env.DATABASE_URL) fs.rmSync(process.env.PGLITE_DIR ?? "./.pglite", { recursive: true, force: true });
  const db = await connect();

  // ---- admin (no public sign-up for admins); always kept in sync with the env ----
  const adminUsername = (process.env.ADMIN_USERNAME || "anas").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "123";
  const { default: bcrypt } = await import("bcryptjs");
  const adminHash = await bcrypt.hash(adminPassword, 10);
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.email, "admin@influencelink.pk"));
  if (admin) await db.update(s.users).set({ username: adminUsername, passwordHash: adminHash }).where(eq(s.users.id, admin.id));
  else await db.insert(s.users).values({ email: "admin@influencelink.pk", username: adminUsername, passwordHash: adminHash, name: "Anas (Admin)", role: "admin" });
  console.log(`Admin login: ${adminUsername} / ${process.env.ADMIN_PASSWORD ? "(ADMIN_PASSWORD)" : adminPassword}`);
  if (adminPassword.length < 8) console.warn("WARNING: weak admin password. Set ADMIN_PASSWORD before sharing a public deployment.");

  if (process.env.SEED_DEMO_DATA === "false") return;
  const [hasBrands] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "brand")).limit(1);
  if (hasBrands) {
    console.log("Demo data already present; left unchanged. (Local: npm run db:seed -- --reset to start over.)");
    return;
  }

  const brands: ({ id: string; role: "brand" } & (typeof BRANDS)[number])[] = [];
  for (const b of BRANDS) {
    const id = await registerUser(db, { role: "brand", name: b.name, email: b.email, password: PASSWORD, publicName: b.company, city: b.city });
    await db.update(s.brandProfiles).set({ industry: b.industry }).where(eq(s.brandProfiles.userId, id));
    brands.push({ id, role: "brand" as const, ...b });
  }

  const now = new Date();
  const creatorIds: Record<string, string> = {};
  for (const [i, c] of CREATORS.entries()) {
    const email = `${c.accounts[0].handle}@creator.pk`;
    const id = await registerUser(db, { role: "creator", name: c.name, email, password: PASSWORD, publicName: c.display, city: c.city });
    creatorIds[c.display] = id;
    await db
      .update(s.creatorProfiles)
      .set({
        niches: c.niches, bio: c.bio, ugcRatePkr: c.ugc, dedicatedRatePkr: c.dedicated, languages: ["Urdu", "English"],
        featuredUntil: i === 6 ? new Date(now.getTime() + 20 * DAY) : null,
      })
      .where(eq(s.creatorProfiles.userId, id));

    for (const a of c.accounts) {
      const [acc] = await db
        .insert(s.socialAccounts)
        .values({ creatorId: id, platform: a.platform, handle: a.handle, url: `https://example.com/${a.platform}/${a.handle}`, dataSource: "demo", ownershipVerified: !c.fake, verificationCode: `IL-DEMO${i}`, lastSyncedAt: now })
        .returning();
      // 12 weekly snapshots of steady growth (or a spike for bought followers).
      const weeks = 12;
      for (let w = 0; w < weeks; w++) {
        const growth = 1 - (weeks - 1 - w) * 0.006;
        let followers = Math.round(a.followers * growth);
        if (c.fake === "bought_followers" && w < 8) followers = Math.round(a.followers * 0.55 * (1 - (7 - w) * 0.004));
        const views = jitter(followers * a.viewRatio, 0.08);
        const interactionsBase = a.platform === "tiktok" || a.platform === "youtube" ? views : followers;
        const likes = jitter(interactionsBase * a.er * 0.95, 0.08);
        const comments = Math.max(1, jitter(interactionsBase * a.er * 0.05, 0.15));
        // Genuine audiences: distinct comments. Bot farm: repeats drawn from a stock list.
        const shuffled = [...GENUINE].sort(() => rand() - 0.5);
        await db.insert(s.metricSnapshots).values({
          socialAccountId: acc.id,
          capturedAt: new Date(now.getTime() - (weeks - 1 - w) * 7 * DAY),
          followers, avgViews: views, avgLikes: likes, avgComments: comments, postsSampled: 12,
          audiencePkPct: a.pk,
          sampleComments: w !== weeks - 1 ? [] : c.fake === "bot_comments" || c.fake === "bought_views" ? Array.from({ length: 15 }, () => BOT[Math.floor(rand() * BOT.length)]) : shuffled,
          source: "demo",
        });
      }
    }
    await recomputeAuthenticity(db, id);
  }

  // Booking history so "performs well in this niche" has data to work with.
  const history: [brandIdx: number, creator: string, niche: string, price: number, rating: number][] = [
    [0, "Ayesha Glows", "Beauty", 18000, 5], [0, "Ayesha Glows", "Beauty", 18000, 5], [0, "Ayesha Glows", "Beauty", 16000, 4],
    [0, "Rabia Skin Notes", "Beauty", 9500, 5], [0, "Mahnoor Styles", "Beauty", 11000, 4],
    [1, "Sana's Kitchen", "Food", 14000, 5], [1, "Sana's Kitchen", "Food", 14000, 5], [1, "Saad Eats Karachi", "Food", 15000, 4],
    [2, "Hamza Tech PK", "Tech", 35000, 5], [2, "Hamza Tech PK", "Tech", 35000, 4], [2, "Fahad on Wheels", "Tech", 28000, 3],
  ];
  const past = new Date(now.getTime() - 40 * DAY);
  for (const [bi, display, niche, price, rating] of history) {
    const creator = { id: creatorIds[display], role: "creator" as const };
    const profile = CREATORS.find((c) => c.display === display)!;
    const platform = profile.accounts[0].platform;
    const id = await bk.createBooking(db, brands[bi], {
      creatorId: creator.id, title: `${BRANDS[bi].company} × ${display}`, type: "dedicated", platform, niche,
      brief: `One dedicated ${platform} post introducing our product to your audience, with honest opinion.`,
      hashtags: "#ad", mentions: "", basePkr: price, deliverBy: new Date(past.getTime() + 10 * DAY), mustShowProduct: true,
    }, past);
    await bk.acceptBooking(db, creator, id);
    const pay = await bk.startPayment(db, brands[bi], id, past);
    if (pay.mode === "simulated") await bk.confirmPayment(db, pay.providerRef, { success: true, amountPkr: pay.amountPkr, code: "000" });
    else throw new Error("Unset JAZZCASH_* variables before seeding (seed uses simulated payments)");
    const ms = await db.select().from(s.milestones).where(eq(s.milestones.bookingId, id)).orderBy(s.milestones.seq);
    for (const [k, m] of ms.entries()) {
      await bk.submitWork(db, creator, m.id, { url: `https://www.${platform}.com/p/demo${k}`, productShown: true, tagsAndDisclosure: true, rawFilesIncluded: true, notes: "Demo submission" }, new Date(past.getTime() + (k + 2) * DAY));
      await bk.approveMilestone(db, brands[bi], m.id);
    }
    await bk.leaveReview(db, brands[bi], id, rating, rating >= 5 ? "Delivered on time and the content performed really well." : rating === 4 ? "Good work, small delays." : "Okay result, needed several revisions.");
    await bk.leaveReview(db, creator, id, 5, "Clear brief and quick approvals.");
  }

  // ---------- live bookings: one in every state worth testing ----------
  const C = (display: string) => ({ id: creatorIds[display], role: "creator" as const });
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const ahead = (days: number) => new Date(now.getTime() + days * DAY);
  const milestonesOf = (id: string) => db.select().from(s.milestones).where(eq(s.milestones.bookingId, id)).orderBy(s.milestones.seq);
  async function funded(brandIdx: number, creator: ReturnType<typeof C>, input: Omit<Parameters<typeof bk.createBooking>[2], "creatorId">, createdAt: Date) {
    const id = await bk.createBooking(db, brands[brandIdx], { creatorId: creator.id, ...input }, createdAt);
    await bk.acceptBooking(db, creator, id);
    const pay = await bk.startPayment(db, brands[brandIdx], id, createdAt);
    if (pay.mode !== "simulated") throw new Error("Unset JAZZCASH_* variables before seeding");
    await bk.confirmPayment(db, pay.providerRef, { success: true, amountPkr: pay.amountPkr });
    return id;
  }
  const brief = (what: string) => `${what} Keep it natural and honest; show the product in the first 5 seconds.`;

  // 1. Brand must review: UGC submitted (GlowCo × Mahnoor)
  {
    const id = await funded(0, C("Mahnoor Styles"), { title: "Winter lip balm launch", type: "ugc", platform: "instagram", niche: "Beauty", brief: "Two 30-second UGC videos applying our lip balm, natural light, no music. We will post them on our page.", hashtags: "", mentions: "", basePkr: 13000, usageRights: true, usageRightsFeePkr: 4000, deliverBy: ahead(7) }, ago(3));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Mahnoor Styles"), m.id, { url: "https://drive.google.com/drive/folders/demo", productShown: true, rawFilesIncluded: true, notes: "Both videos in 4K plus vertical crops." });
    await bk.postMessage(db, C("Mahnoor Styles"), id, "Uploaded both videos. Let me know if you'd like a different hook in the first 3 seconds!");
  }
  // 2. Creator must respond to an offer, with a performance bonus (VoltPhone × Usman)
  await bk.createBooking(db, brands[2], { creatorId: creatorIds["Usman Plays"], title: "VoltPhone gaming test", type: "dedicated", platform: "tiktok", niche: "Gaming", brief: "Play 15 minutes of PUBG on the VoltPhone X and talk about frame rate and heating honestly.", hashtags: "#ad #voltphone", mentions: "@voltphone", basePkr: 12000, pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 50, bonusCapPkr: 8000, deliverBy: ahead(10) });
  // 3. Brand must pay: creator accepted, escrow not funded (GlowCo × Rabia)
  {
    const id = await bk.createBooking(db, brands[0], { creatorId: creatorIds["Rabia Skin Notes"], title: "Niacinamide serum explainer", type: "dedicated", platform: "instagram", niche: "Beauty", brief: brief("One reel explaining what niacinamide does and how to layer our serum."), hashtags: "#ad #glowco", mentions: "@glowco", basePkr: 9500, deliverBy: ahead(12) });
    await bk.acceptBooking(db, C("Rabia Skin Notes"), id);
  }
  // 4. Creator must revise: brand asked for changes (Desi Masala × Saad)
  {
    const id = await funded(1, C("Saad Eats Karachi"), { title: "Nihari masala street test", type: "dedicated", platform: "instagram", niche: "Food", brief: brief("Cook nihari with our masala and compare it to a Burns Road plate."), hashtags: "#ad #desimasala", mentions: "@desimasala", basePkr: 15000, deliverBy: ahead(6) }, ago(6));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Saad Eats Karachi"), m.id, { url: "https://www.instagram.com/reel/demo-nihari/", productShown: true, tagsAndDisclosure: true }, ago(2));
    await bk.requestRevision(db, brands[1], m.id, "The masala pack only appears at the very end. Please show it while cooking too.");
  }
  // 5. Admin must decide: open dispute (VoltPhone × Fahad)
  {
    const id = await funded(2, C("Fahad on Wheels"), { title: "VoltPhone car mount review", type: "dedicated", platform: "youtube", niche: "Tech", brief: brief("Review our magnetic car mount on a city drive."), hashtags: "#ad", mentions: "", basePkr: 18000, deliverBy: ahead(3) }, ago(9));
    const [m] = await milestonesOf(id);
    await bk.submitWork(db, C("Fahad on Wheels"), m.id, { url: "https://www.youtube.com/watch?v=demoFahad01", productShown: true, tagsAndDisclosure: true }, ago(3));
    await bk.postMessage(db, brands[2], id, "The video spends 9 minutes on the car and 20 seconds on our mount.");
    await bk.postMessage(db, C("Fahad on Wheels"), id, "The brief said a city drive review. The mount is on screen the whole time.");
    await bk.openDispute(db, brands[2], m.id, "Product barely featured: about 20 seconds of focus in a 10 minute video, brief asked for a review of the mount.");
  }
  // 6. Brand must accept bonus views: post approved, creator reported views (Desi Masala × Sana)
  {
    const id = await funded(1, C("Sana's Kitchen"), { title: "Biryani masala reel + views bonus", type: "dedicated", platform: "instagram", niche: "Food", brief: brief("One biryani reel using our masala."), hashtags: "#ad #desimasala", mentions: "", basePkr: 14000, pricingModel: "base_plus_bonus", bonusPer1kViewsPkr: 100, bonusCapPkr: 6000, bonusMeasureAfterDays: 7, deliverBy: ago(5) }, ago(20));
    const [post, bonus] = await milestonesOf(id);
    await bk.submitWork(db, C("Sana's Kitchen"), post.id, { url: "https://www.instagram.com/reel/demo-biryani/", productShown: true, tagsAndDisclosure: true }, ago(12));
    await bk.approveMilestone(db, brands[1], post.id);
    await bk.reportBonusViews(db, C("Sana's Kitchen"), bonus.id, 48_700, "https://drive.google.com/file/d/demo-insights");
  }
  // 7. Two-step deal half done: script approved, final video pending (VoltPhone × Hamza)
  {
    const id = await funded(2, C("Hamza Tech PK"), { title: "VoltPhone X full review", type: "dedicated", platform: "youtube", niche: "Tech", brief: brief("Full review: camera, battery, gaming, value for money."), hashtags: "#ad #voltphone", mentions: "@voltphone", basePkr: 35000, deliverBy: ahead(9) }, ago(5));
    const [script] = await milestonesOf(id);
    await bk.submitWork(db, C("Hamza Tech PK"), script.id, { url: "https://docs.google.com/document/d/demo-script", productShown: true, rawFilesIncluded: true, notes: "Script and shot list attached." }, ago(3));
    await bk.approveMilestone(db, brands[2], script.id);
  }

  // ---------- paid extras ----------
  async function grant(user: { id: string; role: "brand" | "creator" }, product: "featured_listing" | "creator_premium" | "brand_premium") {
    const st = await startPurchase(db, user, product);
    if (st.mode === "simulated") await confirmPurchase(db, st.providerRef, { success: true, amountPkr: st.amountPkr });
  }
  await grant(brands[0], "brand_premium"); // GlowCo: premium brand; Desi Masala & VoltPhone stay free
  await grant(C("Ayesha Glows"), "creator_premium");
  await grant(C("Mahnoor Styles"), "featured_listing");
  await grant(C("Saad Eats Karachi"), "featured_listing");

  // ---------- payout requests (admin queue) ----------
  await requestPayout(db, creatorIds["Ayesha Glows"], { amountPkr: 20_000, method: "JazzCash 0300-1234567" });
  await requestPayout(db, creatorIds["Sana's Kitchen"], { amountPkr: 15_000, method: "Easypaisa 0345-7654321" });

  // ---------- campaigns ----------
  await createCampaign(db, brands[0].id, { title: "Summer sunscreen push", niche: "Beauty", type: "dedicated", platform: "instagram", city: "Karachi", budgetPkr: 20000, brief: "SPF 50 gel sunscreen for oily skin." });
  await createCampaign(db, brands[0].id, { title: "Lip balm UGC pack", niche: "Beauty", type: "ugc", city: "", platform: "", budgetPkr: 10000, brief: "Short UGC clips for our ads." });
  await createCampaign(db, brands[1].id, { title: "Ramadan recipes", niche: "Food", type: "dedicated", city: "", platform: "", budgetPkr: 15000, brief: "Recipes using our spice mixes." });
  await createCampaign(db, brands[2].id, { title: "Budget phone reviews", niche: "Tech", type: "dedicated", platform: "youtube", city: "", budgetPkr: 40000, brief: "Honest review of VoltPhone X." });

  console.log(`Seeded ${BRANDS.length} brands, ${CREATORS.length} creators (3 deliberately fake), ${history.length + 7} bookings.`);
  console.log(`Demo logins (password "${PASSWORD}"): ${BRANDS.map((b) => b.email).join(", ")}, mahnoorstyles@creator.pk, ayeshaglows@creator.pk`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
