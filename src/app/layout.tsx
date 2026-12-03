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
      ? [["/brand", "Dashboard"], ["/creators", "Find creators"], ["/brand/campaigns/new", "New campaign"], ["/upgrade", "Upgrade"]]
      : user?.role === "creator"
        ? [["/creator", "Dashboard"], ["/creator/profile", "Profile"], ["/creator/accounts", "Social accounts"], ["/upgrade", "Get featured"]]
        : user?.role === "admin"
          ? [["/admin", "Review queue"], ["/creators", "Creators"]]
          : [["/creators", "Browse creators"]];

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
                <span className="text-ink-soft">
                  {user.name} · <span className="capitalize">{user.role}</span>
                </span>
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
        <footer className="border-t border-line bg-white py-6 text-center text-xs text-ink-soft">
          InfluenceLink is an academic Technopreneurship project (Iqra University). Payments run in test mode.
        </footer>
      </body>
    </html>
  );
}
