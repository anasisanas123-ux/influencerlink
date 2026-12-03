/**
 * JazzCash "Page Redirection" (hosted checkout) v1.1.
 *
 * Flow: we build a signed form → the browser auto-posts it to JazzCash → the customer
 * pays with their JazzCash wallet → JazzCash posts the result back to our return URL,
 * where we verify the signature before marking escrow as funded.
 *
 * Signing: HMAC-SHA256 keyed with the integrity salt over
 *   salt & value1 & value2 ...   (all non-empty pp_/ppmpf_ fields, sorted by field name)
 *
 * Sandbox credentials come from the JazzCash merchant sandbox portal. Test this flow
 * against the sandbox before relying on it; field requirements can change.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const JAZZCASH_SANDBOX_URL =
  "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/";

export type JazzCashConfig = {
  merchantId: string;
  password: string;
  integritySalt: string;
  returnUrl: string;
  postUrl: string;
};

export function jazzCashConfig(): JazzCashConfig | null {
  const { JAZZCASH_MERCHANT_ID, JAZZCASH_PASSWORD, JAZZCASH_INTEGRITY_SALT, APP_URL, JAZZCASH_POST_URL } = process.env;
  if (!JAZZCASH_MERCHANT_ID || !JAZZCASH_PASSWORD || !JAZZCASH_INTEGRITY_SALT || !APP_URL) return null;
  return {
    merchantId: JAZZCASH_MERCHANT_ID,
    password: JAZZCASH_PASSWORD,
    integritySalt: JAZZCASH_INTEGRITY_SALT,
    returnUrl: `${APP_URL.replace(/\/$/, "")}/api/payments/jazzcash/return`,
    postUrl: JAZZCASH_POST_URL || JAZZCASH_SANDBOX_URL,
  };
}

export function secureHash(fields: Record<string, string>, integritySalt: string): string {
  const values = Object.keys(fields)
    .filter((k) => (k.startsWith("pp_") || k.startsWith("ppmpf_")) && k !== "pp_SecureHash")
    .sort()
    .map((k) => fields[k])
    .filter((v) => v !== undefined && v !== null && v !== "");
  const message = [integritySalt, ...values].join("&");
  return createHmac("sha256", integritySalt).update(message, "utf8").digest("hex").toUpperCase();
}

/** JazzCash expects Pakistan time, formatted yyyyMMddHHmmss. */
export function pktTimestamp(d: Date): string {
  const pkt = new Date(d.getTime() + 5 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${pkt.getUTCFullYear()}${p(pkt.getUTCMonth() + 1)}${p(pkt.getUTCDate())}${p(pkt.getUTCHours())}${p(pkt.getUTCMinutes())}${p(pkt.getUTCSeconds())}`;
}

export function buildCheckoutFields(
  cfg: JazzCashConfig,
  p: { txnRefNo: string; amountPkr: number; billReference: string; description: string; now: Date },
): Record<string, string> {
  const fields: Record<string, string> = {
    pp_Version: "1.1",
    pp_TxnType: "MWALLET",
    pp_Language: "EN",
    pp_MerchantID: cfg.merchantId,
    pp_SubMerchantID: "",
    pp_Password: cfg.password,
    pp_BankID: "TBANK",
    pp_ProductID: "RETL",
    pp_TxnRefNo: p.txnRefNo,
    pp_Amount: String(p.amountPkr * 100), // paisa
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: pktTimestamp(p.now),
    pp_BillReference: p.billReference.replace(/[^A-Za-z0-9]/g, "").slice(0, 20),
    pp_Description: p.description.replace(/[^A-Za-z0-9 .,-]/g, "").slice(0, 100),
    pp_TxnExpiryDateTime: pktTimestamp(new Date(p.now.getTime() + 86_400_000)),
    pp_ReturnURL: cfg.returnUrl,
    ppmpf_1: "",
    ppmpf_2: "",
    ppmpf_3: "",
    ppmpf_4: "",
    ppmpf_5: "",
  };
  fields.pp_SecureHash = secureHash(fields, cfg.integritySalt);
  return fields;
}

/** Verifies the signature JazzCash puts on the response it posts back to us. */
export function verifyResponse(fields: Record<string, string>, integritySalt: string): boolean {
  const given = fields.pp_SecureHash;
  if (!given) return false;
  const expected = secureHash(fields, integritySalt);
  const a = Buffer.from(expected);
  const b = Buffer.from(given.toUpperCase());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** "000" is success; "124" means pending (customer still confirming on their phone). */
export function isSuccess(fields: Record<string, string>): boolean {
  return fields.pp_ResponseCode === "000";
}

export function newTxnRef(now: Date): string {
  // Max 20 chars, unique per transaction.
  return `T${pktTimestamp(now)}${Math.floor(Math.random() * 1e5).toString().padStart(5, "0")}`;
}
