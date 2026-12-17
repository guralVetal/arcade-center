import { useEffect, useState } from "react";
import { Button, Modal } from "antd";

const key = (userId: number) => `profile:${userId}:seen-level`;

const readSeen = (userId: number): number | null => {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
};
const writeSeen = (userId: number, level: number) => {
  try { localStorage.setItem(key(userId), String(level)); } catch { /* private mode */ }
};

/** The Level Up animation itself (also shown on the game-over screen). */
export const LevelUpBurst = ({ level }: { level: number }) => (
  <div className="level-up" role="status" aria-live="polite">
    <div className="level-up__rays" aria-hidden />
    <div className="level-up__badge">
      <small>LEVEL UP</small>
      <b>{level}</b>
    </div>
  </div>
);

/**
 * Celebrates levels gained since the player last opened the profile (e.g. while playing).
 * The first visit only remembers the level.
 */
export const LevelUpCelebration = ({ userId, level }: { userId: number; level: number }) => {
  const [shown, setShown] = useState<number | null>(null);

  useEffect(() => {
    const seen = readSeen(userId);
    if (seen !== null && level > seen) setShown(level);
    writeSeen(userId, level);
  }, [userId, level]);

  return (
    <Modal open={shown !== null} footer={null} onCancel={() => setShown(null)} centered width={360}>
      {shown !== null && (
        <div className="level-up-modal">
          <LevelUpBurst level={shown} />
          <h3>Новий рівень!</h3>
          <p>Ви досягли рівня {shown}. Так тримати!</p>
          <Button type="primary" onClick={() => setShown(null)}>Чудово</Button>
        </div>
      )}
    </Modal>
  );
};
