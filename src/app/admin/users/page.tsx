import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { adminUsers } from "@/lib/services/queries";
import { AdminNav } from "@/components/admin-nav";
import { AuthenticityBadge, Badge, Button, Card, Empty, Input, Page, Select, date } from "@/components/ui";

export const metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  await requireUser("admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : undefined;
  const role = sp.role === "brand" || sp.role === "creator" || sp.role === "admin" ? sp.role : undefined;
  const rows = await adminUsers(await getDb(), { q, role });
  const now = new Date();
  const active = (d: Date | null) => d != null && d.getTime() > now.getTime();

  return (
    <Page title="Users" subtitle={`${rows.length} shown`}>
      <AdminNav active="/admin/users" />
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" placeholder="Search name, email, company" defaultValue={q} className="max-w-xs" />
        <Select name="role" defaultValue={role ?? ""} className="max-w-40">
          <option value="">All roles</option>
          <option value="brand">Brands</option>
          <option value="creator">Creators</option>
          <option value="admin">Admins</option>
        </Select>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      <Card>
        {rows.length === 0 ? <Empty>No users match.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-soft">
                  <th className="py-2 pr-3 font-medium">User</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 pr-3 font-medium">Plan</th>
                  <th className="py-2 pr-3 font-medium">Authenticity</th>
                  <th className="py-2 pr-3 text-right font-medium">Bookings</th>
                  <th className="py-2 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3">
                      {r.role === "creator" ? <Link href={`/creators/${r.id}`} className="font-medium text-brand hover:underline">{r.display}</Link>
                        : r.role === "brand" ? <Link href={`/brands/${r.id}`} className="font-medium text-brand hover:underline">{r.company}</Link>
                        : <span className="font-medium">{r.name}</span>}
                      <div className="text-xs text-ink-soft">{r.name} · {r.username ?? r.email}</div>
                    </td>
                    <td className="py-2 pr-3 capitalize">{r.role}</td>
                    <td className="py-2 pr-3">
                      <div className="flex flex-wrap gap-1">
                        {(active(r.brandPremium) || active(r.creatorPremium)) && <Badge tone="good">Premium</Badge>}
                        {active(r.featured) && <Badge tone="info">Featured</Badge>}
                        {!active(r.brandPremium) && !active(r.creatorPremium) && !active(r.featured) && r.role !== "admin" && <span className="text-xs text-ink-soft">Free</span>}
                      </div>
                    </td>
                    <td className="py-2 pr-3">{r.role === "creator" ? <AuthenticityBadge score={r.score} /> : null}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{r.bookings}</td>
                    <td className="py-2 text-xs text-ink-soft">{date(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Page>
  );
}
