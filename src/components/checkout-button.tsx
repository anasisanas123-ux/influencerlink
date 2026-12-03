"use client";

import { useActionState, useEffect, useRef } from "react";
import type { CheckoutStart } from "@/lib/services/bookings";
import { Button, Notice } from "./ui";

export type CheckoutState = { error?: string; start?: CheckoutStart };

/**
 * Starts a payment via a server action, then either auto-posts the signed form to
 * JazzCash or (test mode) offers simulated success/failure buttons.
 * Used for escrow funding and for featured/premium purchases.
 */
export function CheckoutButton({
  label,
  hidden,
  begin,
  simulate,
  variant = "primary",
}: {
  label: string;
  hidden: Record<string, string>;
  begin: (prev: CheckoutState, fd: FormData) => Promise<CheckoutState>;
  simulate: (fd: FormData) => Promise<void>;
  variant?: "primary" | "secondary";
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(begin, {});
  const jazzForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.start?.mode === "jazzcash") jazzForm.current?.submit();
  }, [state.start]);

  if (state.start?.mode === "jazzcash") {
    return (
      <form ref={jazzForm} method="POST" action={state.start.postUrl}>
        {Object.entries(state.start.fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <p className="text-sm">Redirecting to JazzCash…</p>
        <noscript>
          <Button type="submit">Continue to JazzCash</Button>
        </noscript>
      </form>
    );
  }

  if (state.start?.mode === "simulated") {
    const ref = state.start.providerRef;
    return (
      <div className="space-y-3">
        <Notice tone="warn">Test mode: JazzCash isn&apos;t configured, so no real money moves. Choose what the payment provider would answer.</Notice>
        <div className="flex flex-wrap gap-3">
          {(["success", "failure"] as const).map((outcome) => (
            <form key={outcome} action={simulate}>
              <input type="hidden" name="providerRef" value={ref} />
              <input type="hidden" name="outcome" value={outcome} />
              <Button type="submit" variant={outcome === "success" ? "primary" : "secondary"}>
                {outcome === "success" ? "Simulate successful payment" : "Simulate failed payment"}
              </Button>
            </form>
          ))}
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <Button type="submit" variant={variant} disabled={pending}>
        {pending ? "Starting…" : label}
      </Button>
    </form>
  );
}
