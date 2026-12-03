import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { listContactMessages } from "@/lib/services/contact";
import { AdminNav } from "@/components/admin-nav";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Empty, Page, cx, date } from "@/components/ui";
import { markHandledAction } from "../actions";

export const metadata = { title: "Inbox" };

export default async function AdminInbox() {
  await requireUser("admin");
  const rows = await listContactMessages(await getDb());
  const open = rows.filter((r) => !r.handled).length;
  return (
    <Page title="Inbox" subtitle={`Contact form messages · ${open} open`}>
      <AdminNav active="/admin/inbox" />
      <Card>
        {rows.length === 0 ? <Empty>No messages.</Empty> : (
          <ul className="divide-y divide-line">
            {rows.map((m) => (
              <li key={m.id} className={cx("flex flex-wrap gap-4 py-4", m.handled && "opacity-60")}>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{m.name}</strong>
                    <a href={`mailto:${m.email}`} className="text-brand hover:underline">{m.email}</a>
                    <Badge tone="info">{m.topic}</Badge>
                    {m.handled && <Badge tone="good">Handled</Badge>}
                    <span className="text-xs text-ink-soft">{date(m.createdAt)}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line">{m.message}</p>
                </div>
                {!m.handled && (
                  <ActionForm action={markHandledAction} submitLabel="Mark handled" submitVariant="secondary">
                    <input type="hidden" name="id" value={m.id} />
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}
