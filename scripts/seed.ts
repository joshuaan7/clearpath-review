// npm run db:seed : resets the demo data in the database.
import "./env";
import { resetDemo } from "@/lib/seed";

async function main() {
  const started = Date.now();
  await resetDemo();
  console.log(`Demo data reset in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
