import admin from "firebase-admin";
import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../config/repo-root.js";
import type { AppEnv } from "../config/env.js";

let app: admin.app.App | null = null;

export function getFirebase(env: AppEnv): admin.app.App {
  if (app) return app;
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    app = admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      }),
    });
    return app;
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_FILE) {
    // A relative path is taken from the repo root (e.g. ./secrets/...), not the working directory.
    const file = path.resolve(REPO_ROOT, env.FIREBASE_SERVICE_ACCOUNT_FILE);
    const json = JSON.parse(readFileSync(file, "utf8"));
    app = admin.initializeApp({ credential: admin.credential.cert(json) });
    return app;
  }
  throw new Error("Firebase credentials not configured");
}
