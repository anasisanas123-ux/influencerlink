import { Card, Page } from "@/components/ui";

export const metadata = { title: "Terms of use" };

const SECTIONS: [string, string][] = [
  ["About this service", "InfluenceLink is an academic project (Iqra University, Technopreneurship). It demonstrates a marketplace for influencer marketing. Payments run in test mode and no real money is moved. These terms describe how the service is designed to work."],
  ["Accounts", "You must give accurate information, keep your password private, and only list social accounts you own. Brands and creators are responsible for what they post and agree to."],
  ["Bookings and escrow", "A booking starts when a brand sends an offer and the creator accepts it, which signs the generated agreement for both sides. The brand pays the full amount into escrow before work begins. Each milestone is released when the brand approves it, or automatically when the brand's review window passes without a response."],
  ["Fees", "InfluenceLink keeps 15% of every amount released to a creator. Featured listings and premium plans are optional, charged up front for 30 days, and do not renew automatically."],
  ["Disputes", "Either party can open a dispute on submitted work; a brand can also dispute a missed deadline. Disputed money stays in escrow until the InfluenceLink team reviews the brief, the work and the booking messages and decides to release, refund or split it. That decision on the escrowed funds is final."],
  ["Honest content", "Sponsored posts must be clearly disclosed. Brands must not make misleading product claims. Nobody may buy fake followers, views or reviews, or ask others to. Authenticity scores are automated indicators; serious flags are reviewed by a person before any action is taken."],
  ["Staying on the platform", "Payments for work agreed on InfluenceLink must go through InfluenceLink. Off-platform deals are not protected by escrow, disputes or reviews."],
  ["Content rights", "Creators keep ownership of their content unless the booking includes paid usage rights, which allow the brand to use it in its own posts and ads for 12 months."],
  ["Changes and ending", "We may update these terms; continued use means you accept the update. You can stop using the service at any time. We may suspend accounts that break these terms, after review."],
];

export default function Terms() {
  return (
    <Page title="Terms of use" subtitle="Plain-language summary. Last updated December 2026.">
      <Card>
        <ol className="space-y-5">
          {SECTIONS.map(([h, p], i) => (
            <li key={h}>
              <h2 className="font-semibold">{i + 1}. {h}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{p}</p>
            </li>
          ))}
        </ol>
      </Card>
    </Page>
  );
}
