import { Input, QRCode, Space } from "antd";
import { useState } from "react";

const ConverterQRCode = () => {
  const [text, setText] = useState("https://uainfo.org/");

  return (
    <Space className="QRCode" direction="vertical" align="center">
      <QRCode value={text || "-"} />
      <Input
        placeholder="-"
        maxLength={160}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
    </Space>
  );
};

export default ConverterQRCode;
