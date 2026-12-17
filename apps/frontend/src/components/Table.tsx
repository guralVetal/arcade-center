import { Table, type TableProps } from "antd";

interface TableFormProps<RecordType> {
  columns: TableProps<RecordType>["columns"];
  data: RecordType[];
  scroll?: TableProps<RecordType>["scroll"];
  onChange?: TableProps<RecordType>["onChange"];
}

// TODO(types): Tighten with explicit row schemas at the call sites.
export const TableForm = <RecordType extends { id?: string | number }>({
  columns,
  data,
  scroll,
  onChange,
}: TableFormProps<RecordType>) => (
  <Table<RecordType>
    columns={columns}
    dataSource={data}
    onChange={onChange}
    pagination={false}
    scroll={scroll}
    rowKey={(record, index) => `${record.id ?? ""}-${index ?? 0}`}
  />
);
