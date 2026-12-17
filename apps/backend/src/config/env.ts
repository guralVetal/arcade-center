import { z } from "zod";

// Treat empty strings as "not set" so .default() can fall through.
// .env files frequently have `KEY=` for values the user hasn't filled in yet.
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

const requiredString = (label: string) =>
  z.string().min(1, `${label} must not be empty`);

const Env = z.object({
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().default(4000)),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  DB_HOST: requiredString("DB_HOST"),
  DB_PORT: z.preprocess(emptyToUndefined, z.coerce.number().default(5432)),
  DB_USER: requiredString("DB_USER"),
  DB_PASSWORD: requiredString("DB_PASSWORD"),
  DB_NAME: requiredString("DB_NAME"),

  // Firebase: either env vars OR file path. emptyToUndefined matters because
  // docker-compose substitutes `${FOO:-}` to an empty string for any unset
  // host var, and a bare .min(1).optional() rejects "" instead of treating
  // it as missing. (Precedence between env-vars and file is decided in
  // getFirebase — env-vars win when all three are present.)
  FIREBASE_PROJECT_ID:           z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  FIREBASE_CLIENT_EMAIL:         z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  FIREBASE_PRIVATE_KEY:          z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  FIREBASE_SERVICE_ACCOUNT_FILE: z.preprocess(emptyToUndefined, z.string().min(1).optional()),

  OPEN_WEATHER_MAP_KEY: requiredString("OPEN_WEATHER_MAP_KEY"),
  RAPIDAPI_KEY: z.string().default(""),

  ADMIN_EMAIL: requiredString("ADMIN_EMAIL").pipe(z.string().email("ADMIN_EMAIL must be a valid email")),
}).refine(
  (e) => (e.FIREBASE_PROJECT_ID && e.FIREBASE_CLIENT_EMAIL && e.FIREBASE_PRIVATE_KEY) || e.FIREBASE_SERVICE_ACCOUNT_FILE,
  { message: "Provide FIREBASE_* env vars or FIREBASE_SERVICE_ACCOUNT_FILE" }
);

export type AppEnv = z.infer<typeof Env>;
export function loadEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  // For the env-vars path, all three Firebase vars are required together; refine above enforces that.
  return Env.parse(source);
}
