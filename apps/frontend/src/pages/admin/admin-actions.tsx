import { useEffect, useState } from "react";
import { Table, Tag, Input, Select, Space, message } from "antd";
import dayjs from "dayjs";
import { api, type Page, type AdminActionRow } from "../../api/endpoints.js";

const actionColor: Record<string, string> = {
  profile_edit: "blue", role_change: "geekblue", block: "red", unblock: "green",
};

export const AdminActionsPage = () => {
  const [data, setData] = useState<Page<AdminActionRow>>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [actorEmail, setActorEmail] = useState("");
  const [targetEmail, setTargetEmail] = useState("");
  const [action, setAction] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.admin.adminActions({
          page, limit: pageSize,
          actorEmail: actorEmail || undefined,
          targetEmail: targetEmail || undefined,
          action: action as never,
        });
        setData(res);
      } catch (e) {
        console.error(e);
        message.error("Не вдалося завантажити дії адмінів");
      } finally { setLoading(false); }
    };
    void load();
  }, [page, pageSize, actorEmail, targetEmail, action]);

  return (
    <div style={{ padding: 16 }}>
      <h2>Дії адмінів</h2>

      <Space style={{ marginBottom: 16 }} wrap>
        <Input.Search placeholder="Хто (email)"   allowClear onSearch={(v) => { setPage(1); setActorEmail(v.trim()); }}  style={{ width: 220 }} />
        <Input.Search placeholder="Над ким (email)" allowClear onSearch={(v) => { setPage(1); setTargetEmail(v.trim()); }} style={{ width: 220 }} />
        <Select
          placeholder="Тип дії"
          allowClear
          style={{ width: 160 }}
          value={action}
          onChange={(v) => { setPage(1); setAction(v); }}
          options={[
            { value: "profile_edit", label: "profile_edit" },
            { value: "role_change",  label: "role_change"  },
            { value: "block",        label: "block"        },
            { value: "unblock",      label: "unblock"      },
          ]}
        />
      </Space>

      <Table<AdminActionRow>
        rowKey="id"
        loading={loading}
        dataSource={data.rows}
        pagination={{
          current: page, pageSize, total: data.total,
          onChange: (p, ps) => { setPage(p); setPageSize(ps); },
        }}
        columns={[
          { title: "Час",      dataIndex: "at",          render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss") },
          { title: "Хто",      dataIndex: "actorEmail",  render: (v: string | null) => v ?? "—" },
          { title: "Дія",      dataIndex: "action",      render: (v: string) => <Tag color={actionColor[v] ?? "default"}>{v}</Tag> },
          { title: "Над ким",  dataIndex: "targetEmail", render: (v: string | null) => v ?? "—" },
          {
            title: "Payload",
            dataIndex: "payload",
            render: (v: unknown) => (
              <pre style={{ margin: 0, maxWidth: 400, whiteSpace: "pre-wrap", fontSize: 12 }}>
                {v == null ? "—" : JSON.stringify(v, null, 2)}
              </pre>
            ),
          },
        ]}
      />
    </div>
  );
};
