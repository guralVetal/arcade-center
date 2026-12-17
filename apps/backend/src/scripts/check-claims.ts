import { loadEnv } from "../config/env.js";
import { getFirebase } from "../lib/firebase-admin.js";

async function main() {
  const email = process.argv[2];
  if (!email) { console.error("usage: tsx check-claims.ts <email>"); process.exit(1); }
  const env = loadEnv();
  const firebase = getFirebase(env);
  try {
    const u = await firebase.auth().getUserByEmail(email);
    console.log("uid:           ", u.uid);
    console.log("email:         ", u.email);
    console.log("disabled:      ", u.disabled);
    console.log("customClaims:  ", JSON.stringify(u.customClaims ?? null));
    console.log("lastSignInTime:", u.metadata.lastSignInTime);
  } catch (err) {
    console.error("getUserByEmail FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
main();
