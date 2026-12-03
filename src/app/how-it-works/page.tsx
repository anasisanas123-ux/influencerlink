import { ButtonLink, Card, Page } from "@/components/ui";

export const metadata = { title: "How it works" };

const BRAND_STEPS = [
  ["Describe your campaign", "Pick a niche, platform, city and budget. We rank creators by how well they've done in that niche, whether they fit your budget, where their audience lives, how real their engagement is, and how reliable they've been. Every suggestion shows why it was made."],
  ["Send an offer", "Choose a flat fee, or a base fee plus a bonus per 1,000 views. Add the brief, required hashtags and deadlines. A plain-language agreement is generated, and you sign it by sending the offer."],
  ["Fund escrow", "Once the creator accepts, you pay the full amount. InfluenceLink holds it; the creator can see it's there but can't touch it yet."],
  ["Review the work", "Each milestone is checked automatically where possible (for YouTube we inspect the live post), then you approve it or ask for changes. If you don't respond within the review window (5 days by default) it's approved automatically."],
  ["Release or dispute", "Approving releases that milestone's payment. If something is wrong, open a dispute: the money stays held until our team reviews the brief, the work and the messages."],
] as const;

const CREATOR_STEPS = [
  ["Build your profile", "Add your niches, rates and portfolio, then link your social accounts. Brands see an authenticity score that's based on your real engagement, not just follower counts."],
  ["Get offers", "Brands find you through search and recommendations. Read the brief and agreement, then accept or decline."],
  ["Work knowing you'll be paid", "You only start once the brand has paid into escrow, so the money is already set aside for you."],
  ["Submit and get paid", "Submit each milestone. When it's approved (or the brand doesn't respond in time) you receive 85% of it in your wallet, ready to withdraw to JazzCash, Easypaisa or your bank."],
] as const;

function Steps({ steps }: { steps: readonly (readonly [string, string])[] }) {
  return (
    <ol className="space-y-5">
      {steps.map(([title, body], i) => (
        <li key={title} className="flex gap-4">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-semibold text-white">{i + 1}</span>
          <div>
            <h3 className="font-semibold">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-ink-soft">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function HowItWorks() {
  return (
    <Page title="How InfluenceLink works" subtitle="One place to find real creators, agree the work, and pay safely.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="For brands"><Steps steps={BRAND_STEPS} /></Card>
        <Card title="For creators"><Steps steps={CREATOR_STEPS} /></Card>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <Card title="UGC or dedicated posts">
          <p className="text-sm text-ink-soft"><strong className="text-ink">UGC:</strong> the creator makes the content and you post it on your own channels. <strong className="text-ink">Dedicated post:</strong> the creator publishes it on their account, disclosed as a paid promotion, and keeps it up for the agreed time.</p>
        </Card>
        <Card title="Spotting fake followers">
          <p className="text-sm text-ink-soft">We look at sudden follower jumps, engagement against what&apos;s normal for the account&apos;s size, views without likes, copy-pasted or bot-like comments, and where the audience lives. Flags are warnings that a person reviews, not automatic bans.</p>
        </Card>
        <Card title="Milestone payments">
          <p className="text-sm text-ink-soft">Deals of PKR 20,000 or more are split: 30% when the script or draft is approved, 70% for the final content. Performance bonuses are held separately and anything not earned goes back to the brand.</p>
        </Card>
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink href="/signup?role=brand">Start as a brand</ButtonLink>
        <ButtonLink href="/signup?role=creator" variant="secondary">Join as a creator</ButtonLink>
        <ButtonLink href="/faq" variant="ghost">Read the FAQ</ButtonLink>
      </div>
    </Page>
  );
}
