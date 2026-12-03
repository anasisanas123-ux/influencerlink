import Link from "next/link";
import { cx } from "./ui";

const LINKS = [
  ["/admin", "Review queue"],
  ["/admin/users", "Users"],
  ["/admin/bookings", "Bookings"],
  ["/admin/transactions", "Transactions"],
  ["/admin/inbox", "Inbox"],
  ["/admin/tools", "Tools"],
] as const;

export function AdminNav({ active }: { active: (typeof LINKS)[number][0] }) {
  return (
    <nav className="mb-6 flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 text-sm" aria-label="Admin">
      {LINKS.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === active ? "page" : undefined}
          className={cx("rounded-lg px-3 py-1.5", href === active ? "bg-brand text-white" : "text-ink-soft hover:bg-canvas hover:text-ink")}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
