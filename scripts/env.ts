// Loads .env.local for command-line scripts (Next.js loads it for the app itself).
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
