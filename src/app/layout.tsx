import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { getCurrentUser } from "@/lib/session";
import { logout } from "./(auth)/actions";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "InfluenceLink", template: "%s · InfluenceLink" },
  description: "Book verified Pakistani creators for UGC and sponsored posts, with payment held safely until the work is approved.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  const links =
    user?.role === "brand"
      ? [["/brand", "Dashboard"], ["/creators", "Find creators"], ["/brand/campaigns/new", "New campaign"], ["/messages", "Messages"], ["/brand/payments", "Payments"], ["/upgrade", "Upgrade"]]
      : user?.role === "creator"
        ? [["/creator", "Dashboard"], ["/creator/profile", "Profile"], ["/creator/accounts", "Social accounts"], ["/messages", "Messages"], ["/creator/earnings", "Earnings"], ["/upgrade", "Get featured"]]
        : user?.role === "admin"
          ? [["/admin", "Review queue"], ["/admin/users", "Users"], ["/admin/bookings", "Bookings"], ["/creators", "Creators"]]
          : [["/creators", "Browse creators"], ["/how-it-works", "How it works"], ["/pricing", "Pricing"], ["/about", "About"]];

  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-line bg-white">
          <nav className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold tracking-tight">
              Influence<span className="text-brand">Link</span>
            </Link>
            <div className="flex flex-1 flex-wrap gap-4 text-sm">
              {links.map(([href, label]) => (
                <Link key={href} href={href} className="text-ink-soft hover:text-ink">
                  {label}
                </Link>
              ))}
            </div>
            {user ? (
              <form action={logout} className="flex items-center gap-3 text-sm">
                <Link href="/settings" className="text-ink-soft hover:text-ink" title="Settings">
                  {user.name} · <span className="capitalize">{user.role}</span>
                </Link>
                <button className="text-brand hover:underline">Log out</button>
              </form>
            ) : (
              <div className="flex gap-4 text-sm">
                <Link href="/login" className="text-ink-soft hover:text-ink">Log in</Link>
                <Link href="/signup" className="font-medium text-brand hover:underline">Sign up</Link>
              </div>
            )}
          </nav>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-line bg-white">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 text-sm sm:grid-cols-4">
            <div>
              <div className="font-bold">Influence<span className="text-brand">Link</span></div>
              <p className="mt-1 text-xs text-ink-soft">Real creators. Payment held until the work is done.</p>
            </div>
            {[
              ["Product", [["/how-it-works", "How it works"], ["/pricing", "Pricing"], ["/creators", "Browse creators"]]],
              ["Company", [["/about", "About"], ["/faq", "FAQ"], ["/contact", "Contact"]]],
              ["Legal", [["/terms", "Terms of use"], ["/privacy", "Privacy"]]],
            ].map(([heading, items]) => (
              <div key={heading as string}>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">{heading as string}</div>
                <ul className="space-y-1">
                  {(items as string[][]).map(([href, label]) => (
                    <li key={href}><Link href={href} className="text-ink-soft hover:text-ink">{label}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="border-t border-line py-4 text-center text-xs text-ink-soft">
            InfluenceLink is an academic Technopreneurship project (Iqra University). Payments run in test mode.
          </p>
        </footer>
      </body>
    </html>
  );
}
