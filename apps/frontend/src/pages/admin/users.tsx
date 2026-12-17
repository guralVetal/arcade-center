import { useEffect, useState } from "react";
import {
  Table, Input, Select, Switch, Modal, message, Space, Tag, Form, Button,
} from "antd";
import { api, type Page } from "../../api/endpoints.js";
import type { UserRow } from "@pkg/shared";

export const AdminUsersPage = () => {
  const [data, setData] = useState<Page<UserRow>>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [blockingUser, setBlockingUser] = useState<UserRow | null>(null);
  const [editForm] = Form.useForm();
  const [blockForm] = Form.useForm();

  const reload = async () => {
    setLoading(true);
    try {
      const res = await api.admin.listUsers({ page, limit: pageSize, q: q || undefined });
      setData(res);
    } catch (e) {
      console.error(e);
      message.error("Не вдалося завантажити користувачів");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void reload(); }, [page, pageSize, q]);

  const onChangeRole = async (id: number, roleCode: "user" | "admin") => {
    try {
      await api.admin.setRole(id, { roleCode });
      message.success("Роль змінено");
      await reload();
    } catch (e) {
      console.error(e);
      message.error("Не вдалося змінити роль");
    }
  };

  const onSubmitBlock = async () => {
    if (!blockingUser) return;
    const { reason } = await blockForm.validateFields();
    try {
      await api.admin.setBlock(blockingUser.id, { blocked: true, reason });
      message.success("Користувача заблоковано");
      setBlockingUser(null);
      blockForm.resetFields();
      await reload();
    } catch (e) {
      console.error(e);
      message.error("Не вдалося заблокувати");
    }
  };

  const onUnblock = async (u: UserRow) => {
    try {
      await api.admin.setBlock(u.id, { blocked: false });
      message.success("Розблоковано");
      await reload();
    } catch (e) {
      console.error(e);
      message.error("Не вдалося розблокувати");
    }
  };

  const onSubmitEdit = async () => {
    if (!editingUser) return;
    const values = await editForm.validateFields();
    try {
      await api.admin.patchUser(editingUser.id, values);
      message.success("Профіль оновлено");
      setEditingUser(null);
      await reload();
    } catch (e) {
      console.error(e);
      message.error("Не вдалося оновити");
    }
  };

  return (
    <div style={{ padding: 16 }}>
      <h2>Користувачі</h2>

      <Space style={{ marginBottom: 16 }}>
        <Input.Search
          placeholder="Пошук за email / іменем"
          allowClear
          onSearch={(v) => { setPage(1); setQ(v.trim()); }}
          style={{ width: 320 }}
        />
      </Space>

      <Table<UserRow>
        rowKey="id"
        loading={loading}
        dataSource={data.rows}
        pagination={{
          current: page,
          pageSize,
          total: data.total,
          onChange: (p, ps) => { setPage(p); setPageSize(ps); },
        }}
        columns={[
          { title: "Email", dataIndex: "email" },
          { title: "Ім'я",   render: (_, r) => `${r.firstname ?? ""} ${r.lastname ?? ""}`.trim() || "—" },
          {
            title: "Роль",
            dataIndex: "roleCode",
            render: (_, r) => (
              <Select<"user" | "admin">
                size="small"
                value={(r.roleCode ?? "user") as "user" | "admin"}
                style={{ width: 110 }}
                options={[{ value: "user", label: "user" }, { value: "admin", label: "admin" }]}
                onChange={(v) => onChangeRole(r.id, v)}
              />
            ),
          },
          {
            title: "Блок",
            dataIndex: "blocked",
            render: (_, r) =>
              r.blocked
                ? <Space><Tag color="red">blocked</Tag><Button size="small" onClick={() => onUnblock(r)}>Unblock</Button></Space>
                : <Switch checked={false} onChange={() => setBlockingUser(r)} />,
          },
          { title: "Останній вхід", dataIndex: "lastlogin", render: (v: string | null) => v ? new Date(v).toLocaleString() : "—" },
          {
            title: "",
            render: (_, r) => <Button size="small" onClick={() => { setEditingUser(r); editForm.setFieldsValue(r); }}>Редагувати</Button>,
          },
        ]}
      />

      <Modal
        title={`Редагувати: ${editingUser?.email ?? ""}`}
        open={!!editingUser}
        onOk={onSubmitEdit}
        onCancel={() => setEditingUser(null)}
        destroyOnHidden
      >
        <Form form={editForm} layout="vertical">
          <Form.Item name="firstname" label="Ім'я"><Input /></Form.Item>
          <Form.Item name="lastname"  label="Прізвище"><Input /></Form.Item>
          <Form.Item name="mobile"    label="Телефон"><Input /></Form.Item>
          <Form.Item name="theme"     label="Тема">
            <Select allowClear options={[{ value: "light", label: "light" }, { value: "dark", label: "dark" }]} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Заблокувати: ${blockingUser?.email ?? ""}`}
        open={!!blockingUser}
        onOk={onSubmitBlock}
        onCancel={() => { setBlockingUser(null); blockForm.resetFields(); }}
        destroyOnHidden
      >
        <Form form={blockForm} layout="vertical">
          <Form.Item name="reason" label="Причина" rules={[{ required: true, message: "Вкажіть причину" }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
