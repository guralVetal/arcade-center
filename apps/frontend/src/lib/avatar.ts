const apiBase = import.meta.env.VITE_API_URL ?? "";

/** Uploaded avatars are stored as backend-relative paths ("/uploads/..."); external ones as full URLs. */
export const resolveAvatarUrl = (
  avatar: string | null | undefined,
  fallback?: string | null,
): string | undefined => {
  if (avatar) return avatar.startsWith("/") ? `${apiBase}${avatar}` : avatar;
  return fallback ?? undefined;
};
