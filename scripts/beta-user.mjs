// Closed beta: create a TripSync account for a teammate or beta tester.
//
// Admin-only. Runs on an administrator's machine with the server-only secret
// key from .env.local; it is never deployed and never part of the app.
//
//   pnpm beta:add-user <email> "<Display name>"     create a confirmed account
//   pnpm beta:add-user <email> --reset              set a new password for an existing account
//
// Prints a one-time generated password ONCE. Share it privately (not in a
// group chat or email thread), and don't store it. No emails are sent, so
// Supabase's email rate limits don't apply. Never prints keys.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY (run from the repo root with .env.local).");
  process.exit(1);
}

const [rawEmail, nameOrFlag] = process.argv.slice(2);
const email = (rawEmail ?? "").trim().toLowerCase();
const reset = nameOrFlag === "--reset";
const name = reset ? "" : (nameOrFlag ?? "").trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || (!reset && (!name || name.length > 80))) {
  console.error('Usage: pnpm beta:add-user <email> "<Display name>"   or   pnpm beta:add-user <email> --reset');
  process.exit(1);
}

// 24 random URL-safe characters (144 bits).
const password = randomBytes(18).toString("base64url");
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUser(address) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Couldn't list users (${error.code ?? error.status ?? "error"}).`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === address);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

try {
  const existing = await findUser(email);
  if (reset) {
    if (!existing) throw new Error("No account with that email.");
    const { error } = await admin.auth.admin.updateUserById(existing.id, { password });
    if (error) throw new Error(`Couldn't reset the password (${error.code ?? error.status ?? "error"}).`);
    console.log(`Password reset for ${email}.`);
  } else {
    if (existing) throw new Error("An account with that email already exists. Use --reset to give them a new password.");
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      // Read by the profiles trigger to set the display name.
      user_metadata: { display_name: name },
    });
    if (error) throw new Error(`Couldn't create the account (${error.code ?? error.status ?? "error"}).`);
    console.log(`Created ${email} (${name}).`);
  }
  console.log(`One-time password: ${password}`);
  console.log("Share it privately. They sign in at /login with this email and password.");
} catch (e) {
  console.error(e instanceof Error ? e.message : "Failed.");
  process.exit(1);
}
