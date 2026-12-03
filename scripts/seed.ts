/**
 * Admin account + demo data. Usage:
 *   npm run db:seed            (local PGlite; stop `npm run dev` first, PGlite allows one process)
 *   npm run db:seed -- --reset (wipe everything except the admin, then reload demo data)
 * With DATABASE_URL set it seeds Neon instead. Vercel runs this on every deploy:
 *   - the admin account is always created/updated from ADMIN_USERNAME / ADMIN_PASSWORD
 *     (defaults: anas / 123; set a strong ADMIN_PASSWORD on a public deployment)
 *   - demo data is only added to an empty database, and not at all if SEED_DEMO_DATA=false
 * Admins can also reset the demo data from the website (Admin → Tools).
 */
import "dotenv/config";
import fs from "node:fs";
import { connect } from "../src/lib/db/connect";
import { ensureAdmin, hasCurrentDemoData, hasDemoData, onlyDemoAccounts, seedDemo, wipeAll } from "../src/lib/demo/seed";
import { DEMO_PASSWORD } from "../src/lib/demo/data";

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset && !process.env.DATABASE_URL) fs.rmSync(process.env.PGLITE_DIR ?? "./.pglite", { recursive: true, force: true });
  const db = await connect();
  if (reset && process.env.DATABASE_URL) await wipeAll(db);

  const admin = await ensureAdmin(db, { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD });
  console.log(`Admin login: ${admin.username} / ${process.env.ADMIN_PASSWORD ? "(ADMIN_PASSWORD)" : "123"}`);
  if (admin.weak) console.warn("WARNING: weak admin password. Set ADMIN_PASSWORD before sharing a public deployment.");

  if (process.env.SEED_DEMO_DATA === "false") return;
  if (await hasDemoData(db)) {
    if (await hasCurrentDemoData(db)) {
      console.log("Demo data already present; left unchanged. (Reset it with --reset or from Admin → Tools.)");
      return;
    }
    // An older demo set is installed. Upgrade it only if nobody real has signed up.
    if (process.env.SEED_REFRESH_DEMO === "false" || !(await onlyDemoAccounts(db))) {
      console.log("Older demo data found alongside real accounts; left unchanged. Use Admin → Tools → Reset demo data to replace it.");
      return;
    }
    console.log("Older demo data found and only demo accounts exist: replacing it with the current demo set.");
    await wipeAll(db);
  }
  const t = Date.now();
  const r = await seedDemo(db);
  console.log(`Seeded ${r.brands} brands, ${r.creators} creators, ${r.bookings} bookings in ${((Date.now() - t) / 1000).toFixed(1)}s. Demo password: "${DEMO_PASSWORD}".`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
