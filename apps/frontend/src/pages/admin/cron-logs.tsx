import { useEffect, useState } from "react";
import { Table, Tag, Select, Input, Space, message, Typography } from "antd";
import dayjs from "dayjs";
import { api, type Page, type CronRunRow } from "../../api/endpoints.js";

const { Paragraph } = Typography;

const statusColor: Record<CronRunRow["status"], string> = {
  running: "blue", success: "green", failed: "red",
};

const fmtDuration = (start: string, end: string | null) => {
  if (!end) return "—";
  const s = dayjs(start), e = dayjs(end);
  const ms = e.diff(s);
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
};

export const AdminCronLogsPage = () => {
  const [data, setData] = useState<Page<CronRunRow>>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [jobName, setJobName] = useState("");
  const [status, setStatus] = useState<CronRunRow["status"] | undefined>();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await api.admin.cronRuns({
          page, limit: pageSize,
          jobName: jobName || undefined,
          status,
        });
        setData(res);
      } catch (e) {
        console.error(e);
        message.error("Не вдалося завантажити логи крона");
      } finally { setLoading(false); }
    };
    void load();
  }, [page, pageSize, jobName, status]);

  return (
    <div style={{ padding: 16 }}>
      <h2>Логи крона</h2>

      <Space style={{ marginBottom: 16 }}>
        <Input.Search placeholder="Job name" allowClear onSearch={(v) => { setPage(1); setJobName(v.trim()); }} style={{ width: 220 }} />
        <Select
          placeholder="Статус"
          allowClear
          style={{ width: 140 }}
          value={status}
          onChange={(v) => { setPage(1); setStatus(v); }}
          options={[
            { value: "running", label: "running" },
            { value: "success", label: "success" },
            { value: "failed",  label: "failed"  },
          ]}
        />
      </Space>

      <Table<CronRunRow>
        rowKey="id"
        loading={loading}
        dataSource={data.rows}
        pagination={{
          current: page, pageSize, total: data.total,
          onChange: (p, ps) => { setPage(p); setPageSize(ps); },
        }}
        columns={[
          { title: "Job",     dataIndex: "jobName" },
          { title: "Початок", dataIndex: "startedAt",  render: (v: string) => dayjs(v).format("YYYY-MM-DD HH:mm:ss") },
          { title: "Кінець",  dataIndex: "finishedAt", render: (v: string | null) => v ? dayjs(v).format("YYYY-MM-DD HH:mm:ss") : "—" },
          { title: "Час",     render: (_, r) => fmtDuration(r.startedAt, r.finishedAt) },
          { title: "Статус",  dataIndex: "status", render: (v: CronRunRow["status"]) => <Tag color={statusColor[v]}>{v}</Tag> },
          { title: "Affected", dataIndex: "rowsAffected" },
          {
            title: "Помилка",
            dataIndex: "error",
            render: (v: string | null) => v
              ? <Paragraph ellipsis={{ rows: 2, expandable: true }} style={{ maxWidth: 400, marginBottom: 0 }}>{v}</Paragraph>
              : "",
          },
        ]}
      />
    </div>
  );
};
