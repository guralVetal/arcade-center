import { useState } from "react";
import { Button, Modal, message } from "antd";
import { useNavigate } from "react-router-dom";
import { AVATAR_PRESETS, AVATAR_PRESET_CODES, type AvatarPreset } from "@pkg/shared";
import { api } from "../../api/endpoints.js";

/** Pick a built-in avatar; uploading an own picture stays in the account settings. */
export const AvatarPicker = ({ open, onClose, onChanged }: {
  open: boolean;
  onClose: () => void;
  onChanged: (avatar: string) => void;
}) => {
  const navigate = useNavigate();
  const [saving, setSaving] = useState<AvatarPreset | null>(null);

  const choose = async (preset: AvatarPreset) => {
    setSaving(preset);
    try {
      const { avatar } = await api.profile.setAvatarPreset(preset);
      onChanged(avatar);
      message.success("Аватар оновлено");
      onClose();
    } catch {
      message.error("Не вдалося змінити аватар");
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal open={open} onCancel={onClose} footer={null} title="Оберіть аватар">
      <div className="avatar-picker" role="list">
        {AVATAR_PRESET_CODES.map((code) => {
          const p = AVATAR_PRESETS[code];
          return (
            <button
              key={code}
              type="button"
              role="listitem"
              aria-label={`Аватар ${code}`}
              className="avatar-picker__item"
              style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
              disabled={saving !== null}
              onClick={() => void choose(code)}
            >
              <span aria-hidden>{saving === code ? "…" : p.emoji}</span>
            </button>
          );
        })}
      </div>
      <Button type="link" onClick={() => navigate("/profile/settings")}>Завантажити власне зображення (PNG/JPEG/WEBP/GIF, до 2 MB)</Button>
    </Modal>
  );
};
