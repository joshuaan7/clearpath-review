// npm run db:guards : makes the database itself refuse edits to versions and audit
// events, so "never edited" doesn't depend on the app behaving. Deletes stay
// possible for the demo reset (a real deployment would revoke those too).
import "./env";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

const STATEMENTS = [
  `CREATE OR REPLACE FUNCTION forbid_update() RETURNS trigger AS $$
   BEGIN
     RAISE EXCEPTION 'rows in % are never edited', TG_TABLE_NAME;
   END;
   $$ LANGUAGE plpgsql`,
  `DROP TRIGGER IF EXISTS versions_no_update ON versions`,
  `CREATE TRIGGER versions_no_update BEFORE UPDATE ON versions FOR EACH ROW EXECUTE FUNCTION forbid_update()`,
  `DROP TRIGGER IF EXISTS events_no_update ON events`,
  `CREATE TRIGGER events_no_update BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION forbid_update()`,
];

async function main() {
  for (const s of STATEMENTS) await db().execute(sql.raw(s));
  // Prove it: an edit to the audit log must fail.
  try {
    await db().execute(sql`UPDATE events SET message = message WHERE id = (SELECT min(id) FROM events)`);
    throw new Error("Guard check failed: an UPDATE on events succeeded.");
  } catch (e) {
    const text = e instanceof Error ? `${e.message} ${String((e as { cause?: unknown }).cause ?? "")}` : String(e);
    if (!text.includes("never edited")) throw e;
  }
  console.log("Versions and events now reject updates (checked).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
