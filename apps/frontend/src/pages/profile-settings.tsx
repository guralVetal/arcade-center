import { useEffect, useState } from "react";
import { Avatar, Button, Card, Form, Input, Select, Spin, Upload, message } from "antd";
import { ArrowLeftOutlined, UploadOutlined, UserOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import type { UploadFile, UploadProps, RcFile } from "antd/es/upload/interface";
import type { UpdateUserInput, UserRow } from "@pkg/shared";
import { api } from "../api/endpoints.js";
import { useAppDispatch, useAppSelector } from "../store/hooks.js";
import { mergeUser } from "../store/slices/user.js";
import TopPanel from "../components/TopPanel.js";
import { resolveAvatarUrl } from "../lib/avatar.js";

type FormValues = {
  firstname: string | null;
  lastname: string | null;
  mobile: string | null;
  theme: "light" | "dark" | null;
};

/** Account settings (personal data, uploaded avatar) — the player profile lives at /profile. */
export const ProfileSettingsPage = () => {
  const dispatch = useAppDispatch();
  const profile = useAppSelector((s) => s.profile.profile);
  const userInfo = useAppSelector((s) => s.user.info as Partial<UserRow>);
  const navigate = useNavigate();
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    api.user.me()
      .then((row) => {
        if (!alive) return;
        dispatch(mergeUser(row as unknown as Record<string, unknown>));
        form.setFieldsValue({
          firstname: row.firstname,
          lastname: row.lastname,
          mobile: row.mobile,
          theme: (row.theme === "light" || row.theme === "dark") ? row.theme : null,
        });
      })
      .catch(() => message.error("Не вдалося завантажити профіль"))
      .finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [dispatch, form]);

  const blankToNull = (v: string | null | undefined) => {
    if (v == null) return null;
    const trimmed = v.trim();
    return trimmed === "" ? null : trimmed;
  };

  const onSave = async (values: FormValues) => {
    setSaving(true);
    try {
      const patch: UpdateUserInput = {
        firstname: blankToNull(values.firstname),
        lastname: blankToNull(values.lastname),
        mobile: blankToNull(values.mobile),
        theme: values.theme ?? null,
      };
      const updated = await api.user.update(patch);
      dispatch(mergeUser(updated as unknown as Record<string, unknown>));
      message.success("Зміни збережено");
    } catch {
      message.error("Не вдалося зберегти зміни");
    } finally {
      setSaving(false);
    }
  };

  const beforeUpload = (file: RcFile) => {
    const ok = /^image\/(png|jpe?g|webp|gif)$/.test(file.type);
    if (!ok) message.error("Лише PNG/JPEG/WEBP/GIF");
    const small = file.size / 1024 / 1024 < 2;
    if (!small) message.error("Максимальний розмір — 2 MB");
    return ok && small;
  };

  const customRequest: UploadProps["customRequest"] = async (options) => {
    const { file, onSuccess, onError } = options;
    setUploading(true);
    try {
      const updated = await api.user.uploadAvatar(file as File);
      dispatch(mergeUser(updated as unknown as Record<string, unknown>));
      onSuccess?.({}, new XMLHttpRequest());
      message.success("Аватар оновлено");
    } catch (e) {
      onError?.(e as Error);
      message.error("Не вдалося завантажити аватар");
    } finally {
      setUploading(false);
    }
  };

  const avatarUrl = resolveAvatarUrl(userInfo.avatar, profile?.photoURL);
  const fileList: UploadFile[] = [];

  return (
    <div className="dashboard-tabs">
      <TopPanel />
      <div className="chart-card-title">
        <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => navigate("/profile")}>Профіль гравця</Button>
        <h1>Налаштування профілю</h1>
      </div>
      <div className="chart-page-cards chart-page-body chart-wight" style={{ padding: 16 }}>
        <Card title="Особисті дані" style={{ maxWidth: 640, width: "100%" }}>
          {!loaded ? (
            <Spin />
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 24 }}>
                <Avatar
                  size={96}
                  src={avatarUrl ? <img src={avatarUrl} alt="avatar" referrerPolicy="no-referrer" /> : undefined}
                  icon={!avatarUrl ? <UserOutlined /> : undefined}
                />
                <Upload
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  showUploadList={false}
                  fileList={fileList}
                  beforeUpload={beforeUpload}
                  customRequest={customRequest}
                  maxCount={1}
                >
                  <Button icon={<UploadOutlined />} loading={uploading}>
                    Завантажити аватар
                  </Button>
                </Upload>
              </div>

              <Form<FormValues>
                form={form}
                layout="vertical"
                onFinish={onSave}
                initialValues={{ firstname: null, lastname: null, mobile: null, theme: null }}
              >
                <Form.Item label="Email">
                  <Input value={userInfo.email ?? profile?.email ?? ""} disabled />
                </Form.Item>
                <Form.Item
                  label="Імʼя"
                  name="firstname"
                  rules={[{ max: 100, message: "Максимум 100 символів" }]}
                >
                  <Input placeholder="Імʼя" />
                </Form.Item>
                <Form.Item
                  label="Прізвище"
                  name="lastname"
                  rules={[{ max: 100, message: "Максимум 100 символів" }]}
                >
                  <Input placeholder="Прізвище" />
                </Form.Item>
                <Form.Item
                  label="Телефон"
                  name="mobile"
                  rules={[{ max: 32, message: "Максимум 32 символи" }]}
                >
                  <Input placeholder="+380..." />
                </Form.Item>
                <Form.Item label="Тема" name="theme">
                  <Select
                    allowClear
                    options={[
                      { label: "Світла", value: "light" },
                      { label: "Темна", value: "dark" },
                    ]}
                    placeholder="Оберіть тему"
                  />
                </Form.Item>
                <Form.Item>
                  <Button type="primary" htmlType="submit" loading={saving}>
                    Зберегти
                  </Button>
                </Form.Item>
              </Form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default ProfileSettingsPage;
