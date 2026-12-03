# InfluenceLink

A marketplace that connects Pakistani brands with creators for UGC and dedicated sponsored posts. It includes fake-engagement detection, niche-aware recommendations, and escrow payments released one milestone at a time.

Built for the Iqra University Technopreneurship project (see the business plan).

## Run it locally

```bash
npm install
npm run db:seed     # creates demo data in ./.pglite (embedded Postgres; nothing to install)
npm run dev         # http://localhost:3000
```

### Logins

| Role | Login | Password |
|---|---|---|
| **Admin** | `anas` | `123` locally; on Vercel the value of `ADMIN_PASSWORD` |
| Brand, Premium | brand@glowco.pk | demo1234 |
| Brand, Premium | brand@lahorethreads.pk | demo1234 |
| Brand, free | brand@desimasala.pk · brand@voltphone.pk · brand@fitfuel.pk · brand@roshnihome.pk | demo1234 |
| Creator, featured | mahnoorstyles@creator.pk | demo1234 |
| Creator, Premium | ayeshaglows@creator.pk | demo1234 |

Other creators log in as `<handle>@creator.pk` (e.g. hamzatechpk@creator.pk).

### What to test (the sample data has one of each)

| Log in as | Open | Try |
|---|---|---|
| brand@glowco.pk | "Winter lip balm launch" | Approve the submitted UGC, or request changes |
| brand@glowco.pk | "Niacinamide serum explainer" | Fund escrow (test-mode payment) |
| brand@glowco.pk | Campaign "Summer sunscreen push" | Ranked recommendations with reasons; fake accounts are left out |
| brand@desimasala.pk | "Biryani masala reel + views bonus" | Accept 48,700 reported views: bonus paid, unused part refunded |
| brand@desimasala.pk | New campaign | Free plan limit (3 campaigns), then Upgrade → Brand Premium |
| brand@voltphone.pk | "VoltPhone X full review" | Two-step deal: script approved, final video pending |
| usmanplays@creator.pk | "VoltPhone gaming test" | Accept or decline an offer with a performance bonus |
| saadeatskhi@creator.pk | "Nihari masala street test" | Resubmit after the brand's revision request |
| mahnoorstyles@creator.pk | Get featured | Buy Creator Premium / extend Featured (test-mode payment) |
| anas | Review queue | Resolve the car-mount dispute, confirm/clear the 3 fake accounts, record payouts |

The demo data has 6 brands, 30 creators and 41 bookings: 30 completed bookings spread over six months (with reviews, chat and payouts), plus live bookings in every state. Three creators are deliberately fake (bought followers, bot comments, bought views) and one is borderline, so you can watch the detector catch them.

Start over with `npm run db:seed -- --reset` locally, or **Admin → Tools → Reset demo data** on the website. On deploy, an older demo set is upgraded automatically, but only if no real accounts exist.

## Pages

| Who | Pages |
|---|---|
| Everyone | Home, How it works, Pricing, About, FAQ, Contact, Terms, Privacy, Browse creators, creator and brand profiles |
| Brands | Dashboard, campaigns with recommendations, booking pages, Messages, Payments, Upgrade, Settings (company profile, password) |
| Creators | Dashboard and payouts, Profile, Social accounts, Messages, Earnings, Get featured, Settings |
| Admin | Review queue (disputes, flags, payouts, ownership), Users, Bookings, Transactions, Inbox (contact form), Tools (run jobs, reset demo data) |

> PGlite allows one process at a time. Stop `npm run dev` before running `db:seed`.

## Commands

| | |
|---|---|
| `npm test` | 69 tests: escrow rules, detection, recommendations, JazzCash signing, full money flows against a real Postgres |
| `npm run typecheck` / `npm run lint` | |
| `npm run db:generate` | create a migration after editing `src/lib/db/schema.ts` |

## How it works

| Area | Where | Notes |
|---|---|---|
| Escrow | `src/lib/domain/escrow.ts`, `src/lib/services/bookings.ts` | The brand pays the full amount up front. Each milestone is released on approval, or automatically after the review window (default 5 days). Disputes freeze the money until an admin releases, refunds or splits it. Every movement is a ledger row, and the held balance can never go negative. |
| Commission | `src/lib/domain/money.ts` | 15% of every amount released to a creator |
| Milestones | `planMilestones` | Under PKR 20k: one milestone. Larger deals: 30% script/draft, then 70% final. Usage rights are added to the final milestone. A performance bonus is held as its own milestone (rate per 1,000 views, up to a cap). |
| Fake-engagement detection | `src/lib/domain/authenticity.ts` | Engagement vs. benchmark, views vs. followers, likes vs. views, comments vs. likes, comment quality and copy-paste, follower growth spikes, audience location. Produces a 0–100 score with plain-language flags. Medium/high flags go to the admin queue; nobody is suspended automatically. |
| Recommendations | `src/lib/domain/recommend.ts` | Business-plan weights: niche 30% (including past results in that niche), budget 25%, audience/location 20%, engagement quality 15%, reliability 10%. Scores below 40 authenticity are excluded. Featured listings only break ties. |
| Work verification | `src/lib/domain/verification.ts` | Rule-based checks. For YouTube, the live video is inspected (public, new, on the creator's own channel, includes #ad and the required tags). Other platforms use the creator's checklist plus brand review. |
| Payments | `src/lib/payments/jazzcash.ts`, `src/app/api/payments/jazzcash/return` | JazzCash hosted checkout, with HMAC-SHA256 signing and a verified callback. Without credentials, the app uses simulated test payments. |

## Paid extras

Prices and perks live in `src/lib/domain/products.ts`. Buying again extends from the current end date. Payments go through the same JazzCash / test-mode checkout, and the money is platform revenue (it never enters escrow).

| Product | Price | Gets |
|---|---|---|
| Featured listing | PKR 500 / 30 days | "Featured" label, shown first in search, wins ties in recommendations (never outranks a better match) |
| Creator Premium | PKR 1,000 / 30 days | "Pro" badge, 12 portfolio links (free: 6), re-check authenticity any time, payouts handled first |
| Brand Premium | PKR 2,500 / 30 days | Unlimited campaigns (free: 3), top 20 recommendations (free: top 5), disputes reviewed first |

## Deploy to Vercel

1. Push this folder to GitHub and import it in Vercel.
2. In the project, open **Storage → Create → Neon Postgres** and connect it. This sets `DATABASE_URL`.
3. Add environment variables: `SESSION_SECRET` (32+ random characters), `APP_URL` (your `https://…vercel.app` URL), `CRON_SECRET`, **`ADMIN_PASSWORD`** (anything strong; otherwise the admin password is `123`), and optionally `YOUTUBE_API_KEY` and the `JAZZCASH_*` sandbox values.
4. Deploy. The `vercel-build` script applies migrations, creates/updates the admin account from `ADMIN_USERNAME`/`ADMIN_PASSWORD`, and loads the sample data into an empty database. Set `SEED_DEMO_DATA=false` to skip the sample data, and `SHOW_DEMO_LOGINS=false` to hide the test-account list on the login page.
5. `vercel.json` runs `/api/cron` daily (auto-releases; authenticity re-check on the 1st of each month). Vercel's free plan allows daily crons. The booking page also applies overdue auto-releases whenever it's opened.

## Known limits (test mode)

- **Payouts and refunds are recorded, not sent.** The JazzCash sandbox has no disbursement API. An admin sends the transfer manually and records the reference. A real launch needs a JazzCash/Easypaisa business account. As the business plan notes, holding client funds also needs a licensed provider and professional advice.
- **Instagram, TikTok and Facebook stats are self-reported** (with a screenshot link) until the platforms' official APIs are approved for the app. Ownership is checked with a code in the creator's bio.
- **No paid AI.** All checks are rule-based. `checkSubmission` and `scoreAuthenticity` are the places to plug in an AI reviewer later.
- **Messages are not real-time.** New messages appear on refresh.
