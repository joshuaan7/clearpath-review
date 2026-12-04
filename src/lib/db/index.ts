import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

// Neon over HTTP: no connection pool to manage on serverless. It has no
// interactive transactions; db.batch() runs several statements as one
// transaction, which the actions use to write a change and its audit event
// together.
function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return drizzle({ client: neon(url), schema });
}

let instance: ReturnType<typeof create> | null = null;

export function db() {
  instance ??= create();
  return instance;
}

export * as t from "./schema";
