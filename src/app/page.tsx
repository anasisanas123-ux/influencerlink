import { ButtonLink } from "@/components/ui";

const STEPS = [
  ["Find the right creator", "Recommendations rank creators by how well they've performed in your niche, your budget, their audience's location and their engagement quality, with the reasons shown."],
  ["Check they're real", "Every creator gets an authenticity score from follower growth, engagement, views-to-likes and comment quality. Suspicious accounts are flagged for our team."],
  ["Pay safely", "Your payment is held in escrow and released milestone by milestone, only when you approve the work. Disputes go to the InfluenceLink team."],
] as const;

export default function Home() {
  return (
    <main>
      <section className="bg-ink text-white">
        <div className="mx-auto max-w-6xl px-4 py-20">
          <p className="text-sm font-semibold uppercase tracking-widest text-teal-300">Influencer marketing for Pakistani brands</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight sm:text-5xl">
            Book real creators. Pay only when the work is done.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-slate-300">
            UGC videos and dedicated posts on Instagram, TikTok, YouTube and Facebook, with fake-follower checks and escrow payments built in.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/signup?role=brand">I&apos;m a brand</ButtonLink>
            <ButtonLink href="/signup?role=creator" variant="secondary">I&apos;m a creator</ButtonLink>
            <ButtonLink href="/how-it-works" variant="ghost" className="text-teal-200">How it works →</ButtonLink>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-14 md:grid-cols-3">
        {STEPS.map(([title, body], i) => (
          <div key={title} className="rounded-xl border border-line bg-white p-6">
            <div className="text-sm font-semibold text-brand">Step {i + 1}</div>
            <h2 className="mt-1 text-lg font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-16">
        <div className="rounded-xl border border-line bg-white p-6 text-sm text-ink-soft">
          <strong className="text-ink">Pricing:</strong> free to join. InfluenceLink keeps 15% of each completed booking; the rest goes to the creator.
          For a PKR 10,000 campaign the creator receives PKR 8,500.
        </div>
      </section>
    </main>
  );
}
