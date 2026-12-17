declare module "express-serve-static-core" {
  interface Request {
    user?: import("firebase-admin").auth.DecodedIdToken & {
      role?: string;
      blocked?: boolean;
    };
  }
}

export {};
