import {
  ProfileAchievementsSchema,
  ProfileActivityPageSchema,
  ProfileActivityQuery,
  ProfileOverviewQuery,
  ProfileOverviewSchema,
  ProfileProgressSchema,
  SetAvatarPresetInput,
} from "@pkg/shared";
import { z } from "zod";
import { registry } from "../../docs/openapi/registry.js";
import { errorResponses, jsonResponse } from "../../docs/openapi/responses.js";

const tags = ["profile"];
const security = [{ bearerAuth: [] }];

registry.registerPath({
  method: "get",
  path: "/profile/overview",
  tags,
  security,
  summary: "Caller's player profile: level & XP, overall and per-game statistics, records, recent achievements, charts",
  request: { query: ProfileOverviewQuery },
  responses: { 200: jsonResponse(ProfileOverviewSchema, "Profile overview"), ...errorResponses(400, 401, 403) },
});

registry.registerPath({
  method: "get",
  path: "/profile/achievements",
  tags,
  security,
  summary: "Every achievement (Arcade-wide and per game) with status, progress, rarity and XP reward",
  responses: { 200: jsonResponse(ProfileAchievementsSchema, "Achievements"), ...errorResponses(401, 403) },
});

registry.registerPath({
  method: "get",
  path: "/profile/activity",
  tags,
  security,
  summary: "Caller's game sessions across all games (newest first) with XP earned",
  request: { query: ProfileActivityQuery },
  responses: { 200: jsonResponse(ProfileActivityPageSchema, "Activity page"), ...errorResponses(400, 401, 403) },
});

registry.registerPath({
  method: "get",
  path: "/profile/progress",
  tags,
  security,
  summary: "Caller's level, XP and progress to the next level",
  responses: { 200: jsonResponse(ProfileProgressSchema, "Level progress"), ...errorResponses(401, 403) },
});

registry.registerPath({
  method: "put",
  path: "/profile/avatar",
  tags,
  security,
  summary: "Choose a built-in avatar",
  request: { body: { content: { "application/json": { schema: SetAvatarPresetInput } } } },
  responses: { 200: jsonResponse(z.object({ avatar: z.string() }), "New avatar path"), ...errorResponses(400, 401, 403) },
});
