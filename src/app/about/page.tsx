import { Card, Page } from "@/components/ui";

export const metadata = { title: "About" };

const TEAM = [
  { name: "Anas Ahmed", role: "Co-founder · CEO & Technology", body: "Business strategy, website architecture, security, product roadmap and AI development." },
  { name: "Umair Iqbal", role: "Co-founder · COO & Marketing", body: "Brand and creator acquisition, onboarding, campaign support, financial records and partnerships." },
];

export default function About() {
  return (
    <Page title="About InfluenceLink" subtitle="A marketplace connecting Pakistani brands with social media creators.">
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Our mission">
          <p className="text-sm leading-relaxed text-ink-soft">To make influencer marketing accessible, transparent and measurable for Pakistani businesses, while helping creators find fair and reliable earning opportunities.</p>
        </Card>
        <Card title="Our vision">
          <p className="text-sm leading-relaxed text-ink-soft">To become a trusted digital collaboration marketplace for brands and creators across Pakistan.</p>
        </Card>
      </div>

      <Card title="Why we built it" className="mt-6">
        <p className="text-sm leading-relaxed text-ink-soft">
          Small businesses usually find creators through DMs, personal contacts or agencies. That makes it hard to compare prices, check whether followers are real, and trust that work will be delivered, while creators worry about getting paid at all.
          InfluenceLink puts discovery, booking, messaging, payment and reviews in one place. Escrow protects both sides, and authenticity checks help brands avoid fake engagement.
        </p>
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Team</h2>
      <div className="grid gap-6 md:grid-cols-2">
        {TEAM.map((t) => (
          <Card key={t.name}>
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-lg font-semibold text-brand-dark" aria-hidden>
                {t.name.split(" ").map((w) => w[0]).join("")}
              </div>
              <div>
                <div className="font-semibold">{t.name}</div>
                <div className="text-xs text-ink-soft">{t.role}</div>
              </div>
            </div>
            <p className="mt-3 text-sm text-ink-soft">{t.body}</p>
          </Card>
        ))}
      </div>

      <p className="mt-8 text-xs text-ink-soft">
        InfluenceLink is a Technopreneurship semester project at Iqra University, Karachi, proposed as InfluenceLink (Private) Limited. It is not yet a registered company, and payments run in test mode.
      </p>
    </Page>
  );
}
