import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Runs the real migrations in an in-process Postgres (PGlite) with a minimal
 * stand-in for the pieces of Supabase they depend on: the API roles, the
 * auth.users table and auth.uid(). Tests then switch roles to exercise
 * grants and RLS exactly as PostgREST would (SET ROLE + JWT claims).
 */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;

  grant usage on schema auth, public to anon, authenticated, service_role, supabase_auth_admin;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant insert, select on auth.users to supabase_auth_admin;
`;

export const MIGRATIONS_DIR = join(__dirname, "..", "migrations");

export async function createTestDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  return db;
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

/** Creates an auth user the way Supabase Auth does (fires the profile trigger). */
export async function signUp(db: TestDb, id: string, displayName: string) {
  await db.exec("reset role");
  await db.exec("set role supabase_auth_admin");
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [
    id,
    JSON.stringify({ display_name: displayName }),
  ]);
  await db.exec("reset role");
}

/** Runs `fn` as the given user (or anon when null), then always resets the session. */
export async function as<T>(db: TestDb, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role; reset request.jwt.claim.sub;");
  if (userId) {
    await db.exec(`set role authenticated; set request.jwt.claim.sub = '${userId}';`);
  } else {
    await db.exec("set role anon");
  }
  try {
    return await fn();
  } finally {
    await db.exec("reset role; reset request.jwt.claim.sub;");
  }
}
