import Link from "next/link";
import { Page } from "@/components/ui";

export const metadata = { title: "FAQ" };

const FAQ: { group: string; items: [string, string][] }[] = [
  {
    group: "For brands",
    items: [
      ["When do I pay?", "After the creator accepts your offer, you pay the full amount into escrow. Nothing is released to the creator until you approve each milestone."],
      ["What if I don't like the work?", "Ask for changes. While a revision is pending, the auto-approval clock is paused. If you can't agree, open a dispute and our team decides whether to release, refund or split the payment."],
      ["What happens if I forget to review?", "Work is approved automatically after your review window (5 days by default, you can choose 3–14 days when booking). This protects creators from waiting forever."],
      ["How do you know followers are real?", "We check follower growth over time, engagement against normal rates for the account's size, views compared with likes, comment quality and audience location. It's a strong signal, not proof, so serious flags are reviewed by a person."],
      ["Can I use the content in my ads?", "Only if you buy usage rights in the booking (12 months of organic and paid use). Otherwise the creator keeps the rights and you can share with credit."],
      ["What does the performance bonus do?", "For dedicated posts you can pay a base fee plus an amount per 1,000 views, up to a cap. The cap is held in escrow and anything not earned is refunded to you."],
    ],
  },
  {
    group: "For creators",
    items: [
      ["How much do I earn?", "85% of every milestone. InfluenceLink's 15% fee is only taken from money actually released to you."],
      ["Can a brand refuse to pay after I deliver?", "The money is already in escrow before you start. If the brand doesn't respond, it's released automatically; if they dispute, our team reviews the brief and your work."],
      ["How do I withdraw?", "From your dashboard, request a payout to JazzCash, Easypaisa or a bank account. The team processes payouts within two working days."],
      ["Why is my authenticity score low?", "Open Social accounts to see exactly which signals were found. Scores are re-checked monthly, and nothing affects you until a person has reviewed it."],
      ["What is the verification code for?", "Adding it to your bio proves you own the account, so nobody can list your profile as theirs."],
    ],
  },
  {
    group: "Payments and safety",
    items: [
      ["Is this live with real money?", "Not yet. InfluenceLink is an academic project and payments run in test mode. A real launch requires a licensed payment partner to hold funds."],
      ["Can we deal outside the platform?", "Please don't: off-platform payments aren't protected by escrow, disputes or reviews, and moving deals off-platform breaks the agreement."],
    ],
  },
];

export default function FaqPage() {
  return (
    <Page title="Frequently asked questions" subtitle={<>Can&apos;t find your answer? <Link href="/contact" className="text-brand underline">Contact us</Link>.</>}>
      <div className="space-y-8">
        {FAQ.map((g) => (
          <section key={g.group}>
            <h2 className="mb-3 text-lg font-semibold">{g.group}</h2>
            <div className="divide-y divide-line rounded-xl border border-line bg-white">
              {g.items.map(([q, a]) => (
                <details key={q} className="group p-4">
                  <summary className="cursor-pointer list-none font-medium marker:hidden">
                    <span className="mr-2 inline-block text-brand transition group-open:rotate-90">›</span>
                    {q}
                  </summary>
                  <p className="mt-2 pl-5 text-sm leading-relaxed text-ink-soft">{a}</p>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}
