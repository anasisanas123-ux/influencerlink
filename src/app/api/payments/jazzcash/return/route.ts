import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { confirmPayment } from "@/lib/services/bookings";
import { confirmPurchase, isPurchaseRef } from "@/lib/services/purchases";
import { isSuccess, jazzCashConfig, verifyResponse } from "@/lib/payments/jazzcash";

/**
 * JazzCash posts the payment result here (pp_ReturnURL). The signature is verified
 * before anything is trusted: an unsigned or tampered response cannot fund escrow
 * or activate a paid plan.
 */
export async function POST(req: Request) {
  const cfg = jazzCashConfig();
  if (!cfg) return new NextResponse("JazzCash is not configured", { status: 404 });

  const form = await req.formData();
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") fields[k] = v;

  if (!verifyResponse(fields, cfg.integritySalt)) {
    console.warn("JazzCash return with invalid signature", { ref: fields.pp_TxnRefNo });
    return new NextResponse("Invalid signature", { status: 400 });
  }

  const db = await getDb();
  const ref = fields.pp_TxnRefNo;
  const paisa = Number(fields.pp_Amount);
  const success = isSuccess(fields);
  const result = {
    success,
    amountPkr: success && Number.isFinite(paisa) ? Math.round(paisa / 100) : undefined,
    code: fields.pp_ResponseCode,
    message: fields.pp_ResponseMessage,
    raw: Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "pp_Password")),
  };
  const base = process.env.APP_URL ?? req.url;

  // 303 so the browser follows with GET after JazzCash's POST.
  if (await isPurchaseRef(db, ref)) {
    const { product, activated } = await confirmPurchase(db, ref, result);
    return NextResponse.redirect(new URL(`/upgrade?${activated ? "activated" : "failed"}=${product}`, base), 303);
  }
  const { bookingId, funded } = await confirmPayment(db, ref, result);
  return NextResponse.redirect(new URL(`/bookings/${bookingId}${funded ? "" : "?payment=failed"}`, base), 303);
}
