import { Router } from "express";
import path from "node:path";
import fs from "node:fs";
import multer from "multer";
import { UserByEmailQuery, UpdateUserInput } from "@pkg/shared";
import { BadRequestError, NotFoundError, UnauthorizedError } from "../../lib/http-errors.js";
import type { UserService } from "./service.js";
import "./openapi.js";

const AVATAR_DIR = path.resolve(process.cwd(), "uploads", "avatars");
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const splitDisplayName = (name: string | undefined): { firstname: string | null; lastname: string | null } => {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return { firstname: null, lastname: null };
  const idx = trimmed.indexOf(" ");
  if (idx === -1) return { firstname: trimmed, lastname: null };
  return { firstname: trimmed.slice(0, idx), lastname: trimmed.slice(idx + 1).trim() || null };
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => {
      const email = req.user?.email ?? "anon";
      const safe = email.replace(/[^a-zA-Z0-9._-]/g, "_");
      const ext = path.extname(file.originalname).toLowerCase() || ".bin";
      cb(null, `${safe}-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.mimetype)) {
      cb(new BadRequestError("BAD_REQUEST", "Only PNG/JPEG/WEBP/GIF images allowed"));
      return;
    }
    cb(null, true);
  },
});

export function userRouter(svc: UserService): Router {
  const r = Router();

  r.get("/", async (req, res, next) => {
    try {
      const q = UserByEmailQuery.parse(req.query);
      res.json(await svc.byEmail(q.email));
    } catch (e) { next(e); }
  });

  r.get("/me", async (req, res, next) => {
    try {
      const email = req.user?.email;
      if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
      const { firstname, lastname } = splitDisplayName(req.user?.name);
      const row = await svc.getOrCreateByEmail({
        email,
        firstname,
        lastname,
        avatar: req.user?.picture ?? null,
      });
      res.json(row);
    } catch (e) { next(e); }
  });

  r.patch("/me", async (req, res, next) => {
    try {
      const email = req.user?.email;
      if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
      const patch = UpdateUserInput.parse(req.body);
      const rows = await svc.updateByEmail(email, patch);
      const row = rows[0];
      if (!row) throw new NotFoundError("User not found");
      res.json(row);
    } catch (e) { next(e); }
  });

  r.post("/me/avatar", upload.single("avatar"), async (req, res, next) => {
    try {
      const email = req.user?.email;
      if (!email) throw new UnauthorizedError("INVALID_TOKEN", "No email in token");
      if (!req.file) throw new BadRequestError("BAD_REQUEST", "No file uploaded");
      const url = `/uploads/avatars/${req.file.filename}`;
      const rows = await svc.setAvatarByEmail(email, url);
      const row = rows[0];
      if (!row) throw new NotFoundError("User not found");
      res.json(row);
    } catch (e) { next(e); }
  });

  return r;
}
