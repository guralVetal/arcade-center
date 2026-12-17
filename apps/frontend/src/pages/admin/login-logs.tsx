import { useEffect, useState } from "react";
import { Table, Tag, Input, DatePicker, Space, message } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { api, type Page, type LoginEventRow } from "../../api/endpoints.js";

const { RangePicker } = DatePicker;

export const AdminLoginLogsPage = () => {
  const [data, setData] = useState<Page<LoginEventRow>>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [email, setEmail] = useState("");
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const params: Record<string, unknown> = { page, limit: pageSize };
        if (email) params.email = email;
        if (range?.[0]) params.from = range[0].toISOString();
        if (range?.[1]) params.to   = range[1].toISOString();
        const res = await api.admin.loginEvents(params);
        setData(res);
      } catch (e) {
        console.error(e);
        message.error("Не вдалося завантажити логи входу");
      } finally { setLoading(false); }
    };
    void load();
  }, [page, pageSize, email, range]);

  return (
    <div style={{ padding: 16 }}>
      <h2>Логи входу</h2>

      <Space style={{ marginBottom: 16 }} wrap>
        <Input.Search placeholder="Email" allowClear onSearch={(v) => { setPage(1); setEmail(v.trim()); }} style={{ width: 240 }} />
        <RangePicker
          showTime
          value={range as never}
          onChange={(v) => { setPage(1); setRange(v as never); }}
        />
      </Space>

      <Table<LoginEventRow>
        rowKey="id"
        loading={loading}
        dataSource={data.rows}
        pagination={{
          current: page, pageSize, total: data.total,
          onChange: (p, ps) => { setPage(p); setPageSize(ps); },
        }}
        columns={[
          { title: "Час",   dataIndex: "at",   render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss") },
          { title: "Email", dataIndex: "email" },
          { title: "Успіх", dataIndex: "success", render: (v: boolean) => v ? <Tag color="green">success</Tag> : <Tag color="red">fail</Tag> },
          { title: "IP",    dataIndex: "ip" },
          { title: "User-Agent", dataIndex: "userAgent", ellipsis: true },
          { title: "Reason",     dataIndex: "reason", ellipsis: true },
        ]}
      />
    </div>
  );
};
