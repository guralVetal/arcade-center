/**
 * Built-in avatars a player can pick instead of uploading a picture. They are rendered as SVG by
 * the backend (`/api/avatars/presets/<code>.svg`), so `users.avatar` only stores that short path.
 */
export const AVATAR_PRESETS = {
  fox: { emoji: "🦊", from: "#f97316", to: "#b91c1c" },
  robot: { emoji: "🤖", from: "#38bdf8", to: "#1d4ed8" },
  alien: { emoji: "👾", from: "#a855f7", to: "#4c1d95" },
  dragon: { emoji: "🐉", from: "#22c55e", to: "#166534" },
  ghost: { emoji: "👻", from: "#94a3b8", to: "#334155" },
  ninja: { emoji: "🥷", from: "#475569", to: "#0f172a" },
  rocket: { emoji: "🚀", from: "#f43f5e", to: "#7c3aed" },
  cat: { emoji: "🐱", from: "#facc15", to: "#ca8a04" },
  owl: { emoji: "🦉", from: "#d97706", to: "#78350f" },
  joystick: { emoji: "🕹️", from: "#06b6d4", to: "#0e7490" },
} as const;

export type AvatarPreset = keyof typeof AVATAR_PRESETS;
export const AVATAR_PRESET_CODES = Object.keys(AVATAR_PRESETS) as [AvatarPreset, ...AvatarPreset[]];

export const avatarPresetPath = (code: AvatarPreset): string => `/api/avatars/presets/${code}.svg`;

/** Standalone SVG for a preset avatar (gradient circle + emoji). */
export const avatarPresetSvg = (code: AvatarPreset): string => {
  const p = AVATAR_PRESETS[code];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="${p.from}"/><stop offset="1" stop-color="${p.to}"/></linearGradient></defs>`
    + `<rect width="128" height="128" rx="64" fill="url(#g)"/>`
    + `<text x="64" y="66" font-size="64" text-anchor="middle" dominant-baseline="central">${p.emoji}</text>`
    + `</svg>`;
};
