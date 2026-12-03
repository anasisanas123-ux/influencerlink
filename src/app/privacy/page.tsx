import { Card, Page } from "@/components/ui";

export const metadata = { title: "Privacy" };

const SECTIONS: [string, string][] = [
  ["What we collect", "Your name, email, city and profile details; for creators, the social accounts you link and their public or self-reported statistics; booking details, messages, reviews and payment records. Passwords are stored only as secure hashes."],
  ["Why we use it", "To run the marketplace: show profiles, recommend creators, check engagement authenticity, process bookings and payments, resolve disputes and keep the service safe."],
  ["Social media data", "We only use data the platforms allow (for example, the YouTube Data API) or that creators provide themselves. Self-reported statistics are labelled as such."],
  ["Who can see what", "Creator profiles, rates, statistics, authenticity flags and reviews are public. Brand profiles and reviews are public. Bookings, messages and payment records are only visible to the brand, the creator and the InfluenceLink team."],
  ["Payments", "Payments are handled by a payment provider (JazzCash). We store transaction references and amounts, not card or wallet passwords."],
  ["Keeping data", "We keep booking and payment records as long as needed for disputes, accounting and legal reasons, and delete other data when you ask us to close your account."],
  ["Your choices", "You can update your profile and password in Settings, and contact us to download or delete your data."],
];

export default function Privacy() {
  return (
    <Page title="Privacy" subtitle="How InfluenceLink handles your information. Last updated December 2026.">
      <Card>
        <div className="space-y-5">
          {SECTIONS.map(([h, p]) => (
            <section key={h}>
              <h2 className="font-semibold">{h}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{p}</p>
            </section>
          ))}
        </div>
      </Card>
    </Page>
  );
}
