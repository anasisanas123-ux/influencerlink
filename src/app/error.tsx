"use client";

import { Button, ButtonLink } from "@/components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-24 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-ink-soft">Please try again. If it keeps happening, contact us and mention this code.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-ink-soft">{error.digest}</p>}
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/contact" variant="secondary">Contact us</ButtonLink>
      </div>
    </main>
  );
}
