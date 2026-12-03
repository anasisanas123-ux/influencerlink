import { desc, eq } from "drizzle-orm";
import { getDb, schema as s } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { youtubeEnabled } from "@/lib/integrations/youtube";
import { ActionForm } from "@/components/action-form";
import { AuthenticityBadge, Badge, Card, Field, Input, Notice, PLATFORM_LABEL, Page, Select, Textarea, date } from "@/components/ui";
import { connectYoutube, reportStats } from "../actions";
import { recheckAction } from "../../upgrade/actions";
import { creatorIsPremium } from "@/lib/services/purchases";
import Link from "next/link";

export const metadata = { title: "Social accounts" };

export default async function AccountsPage() {
  const u = await requireUser("creator");
  const db = await getDb();
  const [p] = await db.select().from(s.creatorProfiles).where(eq(s.creatorProfiles.userId, u.id));
  const accounts = await db.select().from(s.socialAccounts).where(eq(s.socialAccounts.creatorId, u.id));
  const premium = await creatorIsPremium(db, u.id);
  const [report] = await db.select().from(s.authenticityReports).where(eq(s.authenticityReports.creatorId, u.id)).orderBy(desc(s.authenticityReports.createdAt)).limit(1);

  return (
    <Page title="Social accounts" subtitle={<>Your authenticity score: <AuthenticityBadge score={p.authenticityScore} confidence={p.authenticityConfidence} /></>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card title="Linked accounts">
            {accounts.length === 0 ? (
              <p className="text-sm text-ink-soft">None yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {accounts.map((a) => (
                  <li key={a.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{PLATFORM_LABEL[a.platform]}</strong> @{a.handle}
                      {a.ownershipVerified ? <Badge tone="good">Ownership verified</Badge> : <Badge tone="warn">Ownership not verified</Badge>}
                      <Badge tone={a.dataSource === "api" ? "good" : "none"}>{a.dataSource === "api" ? "Live from API" : a.dataSource === "demo" ? "Demo data" : "Self-reported"}</Badge>
                    </div>
                    {!a.ownershipVerified && (
                      <p className="mt-1 text-xs text-ink-soft">
                        Add <code className="rounded bg-canvas px-1">{a.verificationCode}</code> to your {PLATFORM_LABEL[a.platform]} bio.{" "}
                        {a.platform === "youtube" ? "Then link the channel again." : "Our team will check it and mark the account verified."}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-ink-soft">Last updated {date(a.lastSyncedAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Re-check your score">
            {premium ? (
              <ActionForm action={recheckAction} submitLabel="Re-check now" submitVariant="secondary">
                <p className="text-sm text-ink-soft">Updated your stats? Re-run the authenticity check now (once a day).</p>
              </ActionForm>
            ) : (
              <p className="text-sm text-ink-soft">Scores are re-checked automatically every month. <Link href="/upgrade" className="text-brand underline">Creator Premium</Link> lets you re-check any time.</p>
            )}
          </Card>

          {report && report.flags.length > 0 && (
            <Card title="What the authenticity check found">
              <ul className="space-y-2 text-sm">
                {report.flags.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <Badge tone={f.severity === "high" ? "bad" : f.severity === "medium" ? "warn" : "none"}>{f.severity}</Badge>
                    <span>
                      {f.platform && <strong>{PLATFORM_LABEL[f.platform]}: </strong>}
                      {f.detail}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-soft">
                These are automatic indicators, not accusations. Anything serious is reviewed by a person before it affects you.
              </p>
            </Card>
          )}

          <Card title="Link YouTube (automatic)">
            {youtubeEnabled() ? (
              <ActionForm action={connectYoutube} submitLabel="Link channel">
                <Field label="Channel link or @handle">
                  <Input name="channel" placeholder="https://youtube.com/@yourchannel" required />
                </Field>
                <p className="text-xs text-ink-soft">We read your public stats and recent comments from YouTube and refresh them monthly.</p>
              </ActionForm>
            ) : (
              <Notice tone="none">YouTube linking needs a YOUTUBE_API_KEY on the server. Until then, add YouTube stats manually.</Notice>
            )}
          </Card>
        </div>

        <Card title="Add stats from your insights">
          <ActionForm action={reportStats} submitLabel="Save stats">
            <p className="text-sm text-ink-soft">
              Instagram, TikTok and Facebook don&apos;t share stats with new apps, so enter them from your insights screens. They&apos;re marked as self-reported and checked against your screenshot.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Platform">
                <Select name="platform">
                  <option value="instagram">Instagram</option>
                  <option value="tiktok">TikTok</option>
                  <option value="facebook">Facebook</option>
                  <option value="youtube">YouTube</option>
                </Select>
              </Field>
              <Field label="Username">
                <Input name="handle" placeholder="@yourname" required />
              </Field>
              <Field label="Followers">
                <Input name="followers" type="number" min={0} required />
              </Field>
              <Field label="Avg views per post" hint="Last 10 posts">
                <Input name="avgViews" type="number" min={0} required />
              </Field>
              <Field label="Avg likes per post">
                <Input name="avgLikes" type="number" min={0} required />
              </Field>
              <Field label="Avg comments per post">
                <Input name="avgComments" type="number" min={0} required />
              </Field>
              <Field label="Audience in Pakistan (%)" hint="From audience insights">
                <Input name="audiencePkPct" type="number" min={0} max={100} />
              </Field>
              <Field label="Screenshot link" hint="Google Drive/Imgur link to your insights">
                <Input name="evidenceUrl" type="url" required />
              </Field>
            </div>
            <Field label="Recent comments (optional)" hint="Paste 10–30 recent comments, one per line. Real conversation raises your score.">
              <Textarea name="sampleComments" rows={5} />
            </Field>
          </ActionForm>
        </Card>
      </div>
    </Page>
  );
}
